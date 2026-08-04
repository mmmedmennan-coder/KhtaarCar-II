import jwt, { type SignOptions } from "jsonwebtoken";
import { env } from "./env";
import type { Role } from "@prisma/client";

export interface AccessTokenPayload {
  sub: string; // user id
  role: Role;
  agencyId?: string | null;
}

export interface RefreshTokenPayload {
  sub: string;
  type: "refresh";
}

// The TTLs arrive from the environment as free-form strings ("15m", "30d").
// jsonwebtoken models those as a template-literal union, so this cast is the
// single place we accept that trade-off; env validation already guarantees
// the values are present and non-empty.
const accessTtl = env.JWT_ACCESS_TTL as SignOptions["expiresIn"];
const refreshTtl = env.JWT_REFRESH_TTL as SignOptions["expiresIn"];

export function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, { expiresIn: accessTtl });
}

export function signRefreshToken(userId: string): string {
  return jwt.sign({ sub: userId, type: "refresh" }, env.JWT_REFRESH_SECRET, {
    expiresIn: refreshTtl,
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  return jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
}

export function verifyRefreshToken(token: string): RefreshTokenPayload {
  const payload = jwt.verify(token, env.JWT_REFRESH_SECRET) as RefreshTokenPayload;
  // An access token presented to the refresh endpoint must not be honoured:
  // that would let a leaked 15-minute token be traded up for a 30-day one.
  if (payload.type !== "refresh") {
    throw new jwt.JsonWebTokenError("invalid token type");
  }
  return payload;
}
