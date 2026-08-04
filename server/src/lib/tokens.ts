import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

/**
 * Opaque-secret helpers for refresh tokens and one-time verification codes.
 *
 * Both are stored hashed. Refresh tokens are high-entropy, so a fast SHA-256
 * is the right tool — bcrypt would add latency on every request without
 * adding security against a 256-bit random string. Codes are only six
 * digits, which is why they are additionally rate-limited, attempt-capped
 * and short-lived rather than relying on the hash alone.
 */

/** 256 bits of entropy, URL-safe. */
export function generateOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Constant-time comparison, so a wrong code can't be found by timing. */
export function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/** A zero-padded 6-digit code drawn from a CSPRNG, never Math.random. */
export function generateVerificationCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

/**
 * Parses a duration like `30d`, `15m`, `45s`, `2h` into milliseconds.
 * Used to turn the JWT TTL env vars into a concrete expiry timestamp for
 * the refresh-token rows, so the DB and the token agree on lifetime.
 */
export function parseDuration(value: string): number {
  const match = /^(\d+)\s*(ms|s|m|h|d)$/.exec(value.trim());
  if (!match) throw new Error(`Invalid duration: ${value}`);

  const amount = Number(match[1]);
  switch (match[2]) {
    case "ms":
      return amount;
    case "s":
      return amount * 1000;
    case "m":
      return amount * 60_000;
    case "h":
      return amount * 3_600_000;
    case "d":
      return amount * 86_400_000;
    default:
      throw new Error(`Invalid duration unit: ${value}`);
  }
}

export const VERIFICATION_CODE_TTL_MS = 10 * 60 * 1000;
/** After this many wrong guesses the code is dead and must be re-requested. */
export const VERIFICATION_MAX_ATTEMPTS = 5;
