import type { NextFunction, Request, Response } from "express";
import type { Role } from "@prisma/client";
import { verifyAccessToken } from "../lib/jwt";
import { ForbiddenError, UnauthorizedError } from "../lib/errors";

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    role: Role;
    agencyId?: string | null;
  };
}

/** Requires a valid Bearer access token. Populates req.user. */
export function requireAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : undefined;

  if (!token) {
    throw new UnauthorizedError("Aucun jeton d'authentification fourni.");
  }

  try {
    const payload = verifyAccessToken(token);
    req.user = { id: payload.sub, role: payload.role, agencyId: payload.agencyId };
    next();
  } catch {
    throw new UnauthorizedError("Jeton d'authentification invalide ou expiré.");
  }
}

/**
 * Populates req.user when a valid token is present, and does nothing when it
 * isn't. For endpoints an anonymous visitor may call but where a signed-in
 * owner sees more — a car listing showing its negotiation floor, say.
 *
 * An invalid token is treated as anonymous rather than rejected: the caller
 * asked for the public view and is entitled to it.
 */
export function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : undefined;

  if (token) {
    try {
      const payload = verifyAccessToken(token);
      req.user = { id: payload.sub, role: payload.role, agencyId: payload.agencyId };
    } catch {
      // Deliberately ignored — fall through as an anonymous request.
    }
  }
  next();
}

/** Restricts a route to one or more roles. Must run after requireAuth. */
export function requireRole(...roles: Role[]) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      throw new UnauthorizedError();
    }
    if (!roles.includes(req.user.role)) {
      throw new ForbiddenError();
    }
    next();
  };
}
