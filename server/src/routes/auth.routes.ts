import { Router, type Request, type Response } from "express";
import { authService } from "../services/auth.service";
import { identityService, capabilitiesFor } from "../services/identity.service";
import { userRepository } from "../repositories/user.repository";
import { sessionRepository } from "../repositories/session.repository";
import { validate } from "../middleware/validate";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { authLimiter, expensiveLimiter, writeLimiter } from "../middleware/rateLimit";
import {
  agencyDocumentsSchema,
  changePasswordSchema,
  confirmCodeSchema,
  loginSchema,
  refreshSchema,
  registerSchema,
  renterDocumentsSchema,
  requestCodeSchema,
  updateProfileSchema,
} from "../domain/schemas/auth.schema";
import { UnauthorizedError } from "../lib/errors";
import { isProd } from "../lib/env";

export const authRouter = Router();

const REFRESH_COOKIE = "khtaarcar_refresh";

/**
 * The refresh token is delivered two ways on purpose:
 *  - browsers get an httpOnly, SameSite cookie, which XSS cannot read;
 *  - the native app gets it in the JSON body, because React Native has no
 *    dependable shared cookie jar, and stores it in the OS keystore.
 * Scoping the cookie to /api/auth keeps it off every other request.
 */
const refreshCookieOptions = {
  httpOnly: true,
  secure: isProd,
  sameSite: "lax" as const,
  path: "/api/auth",
  maxAge: 30 * 24 * 60 * 60 * 1000,
};

function sessionContext(req: Request) {
  return { userAgent: req.get("user-agent") ?? null, ip: req.ip ?? null };
}

function readRefreshToken(req: Request): string | undefined {
  const fromBody = (req.body as { refreshToken?: string } | undefined)?.refreshToken;
  return fromBody ?? (req.cookies as Record<string, string> | undefined)?.[REFRESH_COOKIE];
}

function sendSession(
  res: Response,
  session: { accessToken: string; refreshToken: string; user: unknown },
  status = 200
) {
  res.cookie(REFRESH_COOKIE, session.refreshToken, refreshCookieOptions);
  res.status(status).json({
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
    user: session.user,
  });
}

/* ------------------------------------------------------------ credentials */

authRouter.post(
  "/register",
  authLimiter,
  validate(registerSchema),
  asyncHandler(async (req, res) => {
    const session = await authService.register(req.body, sessionContext(req));
    sendSession(res, session, 201);
  })
);

authRouter.post(
  "/login",
  authLimiter,
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const session = await authService.login(req.body, sessionContext(req));
    sendSession(res, session);
  })
);

authRouter.post(
  "/refresh",
  validate(refreshSchema),
  asyncHandler(async (req, res) => {
    const token = readRefreshToken(req);
    if (!token) throw new UnauthorizedError("Session expirée, veuillez vous reconnecter.");

    const session = await authService.refresh(token, sessionContext(req));
    sendSession(res, session);
  })
);

authRouter.post(
  "/logout",
  asyncHandler(async (req, res) => {
    await authService.logout(readRefreshToken(req));
    res.clearCookie(REFRESH_COOKIE, { path: "/api/auth" });
    res.status(204).send();
  })
);

authRouter.post(
  "/logout-all",
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const revoked = await authService.logoutEverywhere(req.user!.id);
    res.clearCookie(REFRESH_COOKIE, { path: "/api/auth" });
    res.json({ revoked });
  })
);

authRouter.post(
  "/change-password",
  requireAuth,
  writeLimiter,
  validate(changePasswordSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await authService.changePassword(req.user!.id, req.body);
    res.clearCookie(REFRESH_COOKIE, { path: "/api/auth" });
    res.status(204).send();
  })
);

/* --------------------------------------------------- two-step verification */

authRouter.post(
  "/verify/request",
  requireAuth,
  // Each send costs money and reaches a real inbox/handset, so this is the
  // tightest limiter in the app.
  expensiveLimiter,
  validate(requestCodeSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const user = await userRepository.findById(req.user!.id);
    if (!user) throw new UnauthorizedError();

    const result = await authService.sendVerificationCode(user, req.body.channel, "signup");
    res.json({ sentTo: result.sentTo, expiresAt: result.expiresAt.toISOString() });
  })
);

authRouter.post(
  "/verify/confirm",
  requireAuth,
  authLimiter,
  validate(confirmCodeSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const user = await authService.confirmVerificationCode(req.user!.id, req.body, "signup");
    res.json(user);
  })
);

/* ---------------------------------------------------------------- profile */

authRouter.get(
  "/me",
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const user = await userRepository.findById(req.user!.id);
    if (!user) throw new UnauthorizedError();

    res.json({
      ...userRepository.toPublic(user),
      capabilities: capabilitiesFor(user),
    });
  })
);

authRouter.patch(
  "/me",
  requireAuth,
  writeLimiter,
  validate(updateProfileSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await identityService.updateProfile(req.user!.id, req.body));
  })
);

authRouter.get(
  "/sessions",
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const sessions = await sessionRepository.listActiveForUser(req.user!.id);
    // Never expose tokenHash — it is the credential, just encoded.
    res.json(
      sessions.map((s) => ({
        id: s.id,
        userAgent: s.userAgent,
        ip: s.ip,
        createdAt: s.createdAt.toISOString(),
        expiresAt: s.expiresAt.toISOString(),
      }))
    );
  })
);

/* -------------------------------------------------------------------- KYC */

authRouter.post(
  "/me/documents",
  requireAuth,
  writeLimiter,
  validate(renterDocumentsSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await identityService.submitRenterDocuments(req.user!.id, req.body));
  })
);

authRouter.post(
  "/agencies/:agencyId/documents",
  requireAuth,
  writeLimiter,
  validate(agencyDocumentsSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const agency = await identityService.submitAgencyDocuments(
      req.user!,
      req.params.agencyId!,
      req.body
    );
    res.json({
      id: agency.id,
      name: agency.name,
      city: agency.city,
      status: agency.status,
      verified: agency.verified,
      documents: {
        registreCommerce: agency.registreCommerce ?? undefined,
        taxId: agency.taxId ?? undefined,
        rcDocUrl: agency.rcDocUrl ?? undefined,
        taxDocUrl: agency.taxDocUrl ?? undefined,
        insuranceDocUrl: agency.insuranceDocUrl ?? undefined,
        status: agency.docStatus,
        rejectionReason: agency.rejectionReason ?? undefined,
      },
    });
  })
);
