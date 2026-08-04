import type { VerificationChannel, VerificationPurpose } from "@prisma/client";
import { userRepository, type PublicUser, type UserWithAgency } from "../repositories/user.repository";
import { sessionRepository } from "../repositories/session.repository";
import { verificationRepository } from "../repositories/verification.repository";
import { hashPassword, verifyPassword } from "../lib/password";
import { signAccessToken } from "../lib/jwt";
import { env } from "../lib/env";
import { getNotifier } from "../lib/notifier";
import {
  generateOpaqueToken,
  generateVerificationCode,
  hashToken,
  parseDuration,
  safeCompare,
  VERIFICATION_CODE_TTL_MS,
  VERIFICATION_MAX_ATTEMPTS,
} from "../lib/tokens";
import { ConflictError, ForbiddenError, HttpError, UnauthorizedError } from "../lib/errors";
import type {
  ChangePasswordInput,
  ConfirmCodeInput,
  LoginInput,
  RegisterInput,
} from "../domain/schemas/auth.schema";

export interface SessionContext {
  userAgent?: string | null;
  ip?: string | null;
}

export interface IssuedSession {
  accessToken: string;
  refreshToken: string;
  user: PublicUser;
}

/** How many verification codes a user may request per hour, per purpose. */
const MAX_CODES_PER_HOUR = 5;

const refreshTtlMs = parseDuration(env.JWT_REFRESH_TTL);

export const authService = {
  async register(input: RegisterInput, context: SessionContext = {}): Promise<IssuedSession> {
    const existing = await userRepository.findByEmail(input.email);
    if (existing) {
      throw new ConflictError("Cet e-mail est déjà utilisé.");
    }

    const passwordHash = await hashPassword(input.password);
    const base = {
      email: input.email,
      passwordHash,
      name: input.name,
      phone: input.phone,
      role: input.role,
      // Nobody is trusted at signup. An admin promotes accounts to `verified`
      // after reviewing documents — auto-verifying was the trust gap in v1.
      verified: false,
      status: "pending" as const,
    };

    const user =
      input.role === "agency"
        ? await userRepository.createWithAgency(base, {
            name: input.agencyName!,
            city: input.agencyCity!,
            phone: input.phone,
            verified: false,
            status: "pending",
          })
        : await userRepository.create(base);

    // Kick off two-step verification straight away; the account works in a
    // limited capacity until at least one channel is confirmed.
    await this.sendVerificationCode(user, "email", "signup");

    return this.issueSession(user, context);
  },

  async login(input: LoginInput, context: SessionContext = {}): Promise<IssuedSession> {
    const user = await userRepository.findByEmail(input.email);

    // Identical error for "no such user" and "wrong password" so login can't
    // be used to enumerate registered e-mails. The dummy hash keeps the
    // timing comparable too, closing the same leak through the side door.
    if (!user) {
      await verifyPassword(input.password, DUMMY_HASH);
      throw new UnauthorizedError("E-mail ou mot de passe incorrect.");
    }

    const valid = await verifyPassword(input.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedError("E-mail ou mot de passe incorrect.");
    }

    assertNotSuspended(user);

    return this.issueSession(user, context);
  },

  /**
   * Exchanges a refresh token for a new pair, rotating the old one.
   *
   * If a token that was already rotated is presented, it means someone is
   * replaying a stolen token — the honest client will have moved on to the
   * successor. We can't tell which party is which, so every session for the
   * user is revoked and both must log in again.
   */
  async refresh(rawToken: string, context: SessionContext = {}): Promise<IssuedSession> {
    const stored = await sessionRepository.findByToken(rawToken);
    if (!stored) {
      throw new UnauthorizedError("Session expirée, veuillez vous reconnecter.");
    }

    if (stored.revokedAt) {
      await sessionRepository.revokeAllForUser(stored.userId);
      throw new UnauthorizedError("Session révoquée. Veuillez vous reconnecter.");
    }

    if (stored.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedError("Session expirée, veuillez vous reconnecter.");
    }

    const user = await userRepository.findById(stored.userId);
    if (!user) {
      throw new UnauthorizedError();
    }
    assertNotSuspended(user);

    const next = await this.createRefreshToken(user.id, context);
    await sessionRepository.markRotated(stored.id, next.record.id);

    return {
      accessToken: signAccessToken({ sub: user.id, role: user.role, agencyId: user.agencyId }),
      refreshToken: next.token,
      user: userRepository.toPublic(user),
    };
  },

  async logout(rawToken: string | undefined): Promise<void> {
    if (!rawToken) return;
    const stored = await sessionRepository.findByToken(rawToken);
    // Logging out an unknown or already-dead token is a no-op, not an error:
    // the caller's intent (be logged out) is satisfied either way.
    if (stored && !stored.revokedAt) {
      await sessionRepository.revoke(stored.id);
    }
  },

  async logoutEverywhere(userId: string): Promise<number> {
    const { count } = await sessionRepository.revokeAllForUser(userId);
    return count;
  },

  async changePassword(userId: string, input: ChangePasswordInput): Promise<void> {
    const user = await userRepository.findById(userId);
    if (!user) throw new UnauthorizedError();

    const valid = await verifyPassword(input.currentPassword, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedError("Mot de passe actuel incorrect.");
    }
    if (input.currentPassword === input.newPassword) {
      throw new ConflictError("Le nouveau mot de passe doit être différent de l'ancien.");
    }

    await userRepository.update(userId, { passwordHash: await hashPassword(input.newPassword) });
    // A password change invalidates every existing session — that is the
    // whole point of changing it after a suspected compromise.
    await sessionRepository.revokeAllForUser(userId);
  },

  /* ------------------------------------------------ two-step verification */

  async sendVerificationCode(
    user: UserWithAgency,
    channel: VerificationChannel,
    purpose: VerificationPurpose = "signup"
  ): Promise<{ sentTo: string; expiresAt: Date }> {
    const oneHourAgo = new Date(Date.now() - 3_600_000);
    const recent = await verificationRepository.countSince(user.id, purpose, oneHourAgo);
    if (recent >= MAX_CODES_PER_HOUR) {
      throw new HttpError(429, "Trop de codes demandés. Réessayez dans une heure.");
    }

    // Issuing a new code retires any outstanding one, so a user who requests
    // twice isn't left guessing which of two codes is live.
    await verificationRepository.consumeAllActive(user.id, channel, purpose);

    const destination = channel === "email" ? user.email : user.phone;
    const code = generateVerificationCode();
    const expiresAt = new Date(Date.now() + VERIFICATION_CODE_TTL_MS);

    await verificationRepository.create({
      userId: user.id,
      channel,
      purpose,
      destination,
      code,
      expiresAt,
    });

    const body = `Votre code de vérification KhtaarCar est ${code}. Il expire dans 10 minutes.`;
    const notifier = getNotifier();
    if (channel === "email") {
      await notifier.sendEmail({ to: destination, subject: "Vérification KhtaarCar", body });
    } else {
      await notifier.sendSms({ to: destination, body });
    }

    return { sentTo: maskDestination(channel, destination), expiresAt };
  },

  async confirmVerificationCode(
    userId: string,
    input: ConfirmCodeInput,
    purpose: VerificationPurpose = "signup"
  ): Promise<PublicUser> {
    const record = await verificationRepository.findActive(userId, input.channel, purpose);
    if (!record) {
      throw new UnauthorizedError("Code invalide ou expiré. Demandez-en un nouveau.");
    }

    if (record.attempts >= VERIFICATION_MAX_ATTEMPTS) {
      await verificationRepository.consume(record.id);
      throw new UnauthorizedError("Trop de tentatives. Demandez un nouveau code.");
    }

    if (!safeCompare(hashToken(input.code), record.codeHash)) {
      await verificationRepository.incrementAttempts(record.id);
      throw new UnauthorizedError("Code invalide ou expiré. Demandez-en un nouveau.");
    }

    await verificationRepository.consume(record.id);

    const updated = await userRepository.update(userId,
      input.channel === "email"
        ? { emailVerifiedAt: new Date() }
        : { phoneVerifiedAt: new Date() }
    );

    return userRepository.toPublic(updated);
  },

  /* ---------------------------------------------------------- session I/O */

  async issueSession(user: UserWithAgency, context: SessionContext): Promise<IssuedSession> {
    const { token } = await this.createRefreshToken(user.id, context);
    return {
      accessToken: signAccessToken({ sub: user.id, role: user.role, agencyId: user.agencyId }),
      refreshToken: token,
      user: userRepository.toPublic(user),
    };
  },

  async createRefreshToken(userId: string, context: SessionContext) {
    const token = generateOpaqueToken();
    const record = await sessionRepository.create({
      userId,
      token,
      expiresAt: new Date(Date.now() + refreshTtlMs),
      userAgent: context.userAgent ?? null,
      ip: context.ip ?? null,
    });
    return { token, record };
  },
};

/**
 * A real bcrypt hash of a value nobody knows, compared against when the
 * e-mail doesn't exist. Without it, "unknown e-mail" would return in ~1 ms
 * and "wrong password" in ~150 ms, which is enough to enumerate accounts.
 */
const DUMMY_HASH = "$2b$12$C6UzMDM.H6dfI/f/IKcEe.Ie5nqBrTJ4KVBWr2Q1H6WQ9pLo0R4Xy";

function assertNotSuspended(user: UserWithAgency): void {
  if (user.status === "suspended") {
    throw new ForbiddenError(
      user.suspendedReason
        ? `Compte suspendu : ${user.suspendedReason}`
        : "Votre compte a été suspendu. Contactez le support."
    );
  }
}

/** `yasmine@khtaarcar.ma` -> `y••••••@khtaarcar.ma`; keeps the hint, drops the PII. */
function maskDestination(channel: VerificationChannel, value: string): string {
  if (channel === "sms") {
    return `${value.slice(0, 4)}••••${value.slice(-2)}`;
  }
  const [local = "", domain = ""] = value.split("@");
  const head = local.slice(0, 1);
  return `${head}${"•".repeat(Math.max(1, local.length - 1))}@${domain}`;
}
