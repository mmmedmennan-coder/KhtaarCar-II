import { Router } from "express";
import rateLimit from "express-rate-limit";
import { authService } from "../services/auth.service";
import { userRepository } from "../repositories/user.repository";
import { validate } from "../middleware/validate";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { loginSchema, registerSchema } from "../domain/schemas/auth.schema";
import { verifyRefreshToken, signAccessToken } from "../lib/jwt";
import { UnauthorizedError } from "../lib/errors";
import { isProd } from "../lib/env";

export const authRouter = Router();

// Brute-force protection on the credential-checking endpoints only.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Trop de tentatives. Veuillez réessayer plus tard." },
});

const REFRESH_COOKIE = "khtaarcar_refresh";
const refreshCookieOptions = {
  httpOnly: true,
  secure: isProd,
  sameSite: "lax" as const,
  path: "/api/auth",
  maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
};

authRouter.post(
  "/register",
  authLimiter,
  validate(registerSchema),
  asyncHandler(async (req, res) => {
    const { accessToken, refreshToken, user } = await authService.register(req.body);
    res.cookie(REFRESH_COOKIE, refreshToken, refreshCookieOptions);
    res.status(201).json({ accessToken, user });
  })
);

authRouter.post(
  "/login",
  authLimiter,
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const { accessToken, refreshToken, user } = await authService.login(req.body);
    res.cookie(REFRESH_COOKIE, refreshToken, refreshCookieOptions);
    res.json({ accessToken, user });
  })
);

authRouter.post(
  "/refresh",
  asyncHandler(async (req, res) => {
    const token = req.cookies?.[REFRESH_COOKIE];
    if (!token) throw new UnauthorizedError("Session expirée, veuillez vous reconnecter.");

    const { sub: userId } = verifyRefreshToken(token);
    const user = await userRepository.findById(userId);
    if (!user) throw new UnauthorizedError();

    const accessToken = signAccessToken({ sub: user.id, role: user.role, agencyId: user.agencyId });
    res.json({ accessToken, user: userRepository.toPublic(user) });
  })
);

authRouter.post("/logout", (_req, res) => {
  res.clearCookie(REFRESH_COOKIE, { path: "/api/auth" });
  res.status(204).send();
});

authRouter.get(
  "/me",
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const user = await userRepository.findById(req.user!.id);
    if (!user) throw new UnauthorizedError();
    res.json(userRepository.toPublic(user));
  })
);
