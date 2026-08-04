import type { NextFunction, Request, RequestHandler, Response } from "express";
import rateLimit from "express-rate-limit";
import { env } from "../lib/env";

const passthrough: RequestHandler = (_req: Request, _res: Response, next: NextFunction) => next();

interface LimiterOptions {
  /** Window length in milliseconds. */
  windowMs: number;
  /** Max requests allowed per window, per IP. */
  limit: number;
  /** Client-facing message when the limit is hit. */
  message?: string;
}

/**
 * Wrapper around express-rate-limit that can be switched off wholesale.
 *
 * Integration tests legitimately hammer the same endpoint dozens of times
 * from one IP; without this they'd start getting 429s mid-suite and fail
 * for reasons unrelated to what they assert.
 */
export function createRateLimiter({ windowMs, limit, message }: LimiterOptions): RequestHandler {
  if (env.DISABLE_RATE_LIMIT) return passthrough;

  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: message ?? "Trop de tentatives. Veuillez réessayer plus tard." },
  });
}

/** Credential-checking endpoints: strict, brute-force oriented. */
export const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  message: "Trop de tentatives de connexion. Veuillez réessayer dans 15 minutes.",
});

/** Any mutating endpoint: generous, abuse-oriented rather than brute-force. */
export const writeLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  limit: 60,
  message: "Trop de requêtes. Veuillez ralentir.",
});

/** Endpoints that fan out to third parties (AI, e-mail, SMS) — the expensive ones. */
export const expensiveLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  limit: 10,
  message: "Trop de requêtes vers ce service. Veuillez patienter une minute.",
});
