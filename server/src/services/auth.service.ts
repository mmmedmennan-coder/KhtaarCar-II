import type { User } from "@prisma/client";
import { userRepository } from "../repositories/user.repository";
import { hashPassword, verifyPassword } from "../lib/password";
import { signAccessToken, signRefreshToken } from "../lib/jwt";
import { ConflictError, UnauthorizedError } from "../lib/errors";
import type { LoginInput, RegisterInput } from "../domain/schemas/auth.schema";

export const authService = {
  async register(input: RegisterInput) {
    const existing = await userRepository.findByEmail(input.email);
    if (existing) {
      throw new ConflictError("Cet e-mail est déjà utilisé.");
    }

    const passwordHash = await hashPassword(input.password);
    const user = await userRepository.create({
      email: input.email,
      passwordHash,
      name: input.name,
      phone: input.phone,
      role: input.role,
      // Agencies start unverified until an admin approves them — never
      // auto-verify on signup, that was a security/trust gap in the old flow.
      verified: false,
    });

    return this.issueTokens(user);
  },

  async login(input: LoginInput) {
    const user = await userRepository.findByEmail(input.email);
    // Deliberately identical error for "no such user" and "wrong password"
    // so login can't be used to enumerate registered emails.
    if (!user) {
      throw new UnauthorizedError("E-mail ou mot de passe incorrect.");
    }

    const valid = await verifyPassword(input.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedError("E-mail ou mot de passe incorrect.");
    }

    return this.issueTokens(user);
  },

  issueTokens(user: User) {
    const accessToken = signAccessToken({
      sub: user.id,
      role: user.role,
      agencyId: user.agencyId,
    });
    const refreshToken = signRefreshToken(user.id);

    return {
      accessToken,
      refreshToken,
      user: userRepository.toPublic(user),
    };
  },
};
