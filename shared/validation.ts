/**
 * Client-side field validators shared by web and mobile.
 *
 * These mirror the server's zod schemas so a user gets instant inline
 * feedback, but they are strictly a UX affordance — the server re-validates
 * everything and remains the only authority. Keeping them here (rather than
 * duplicating regexes in two apps) is what stops the two from drifting.
 */

export const MOROCCO_PHONE_REGEX = /^(?:\+212|0)[5-7]\d{8}$/;

export function isValidEmail(value: string): boolean {
  const trimmed = value.trim();
  // Deliberately conservative: one @, no spaces, a dotted domain.
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed) && trimmed.length <= 254;
}

/** Accepts `+212612345678` and `0612345678`, ignoring spaces, dots and dashes. */
export function isValidMoroccanPhone(value: string): boolean {
  return MOROCCO_PHONE_REGEX.test(value.replace(/[\s.-]/g, ""));
}

/** Normalises any accepted Moroccan phone form to `+212XXXXXXXXX`. */
export function normalizeMoroccanPhone(value: string): string {
  const cleaned = value.replace(/[\s.-]/g, "");
  if (/^0[5-7]\d{8}$/.test(cleaned)) return `+212${cleaned.slice(1)}`;
  return cleaned;
}

export interface PasswordCheck {
  valid: boolean;
  /** Human-readable, French, ordered from most to least important. */
  problems: string[];
  /** 0-4, for a strength meter. */
  score: number;
}

export function checkPassword(value: string): PasswordCheck {
  const problems: string[] = [];
  if (value.length < 8) problems.push("Au moins 8 caractères.");
  if (!/[A-Z]/.test(value)) problems.push("Au moins une majuscule.");
  if (!/[0-9]/.test(value)) problems.push("Au moins un chiffre.");

  let score = 0;
  if (value.length >= 8) score += 1;
  if (value.length >= 12) score += 1;
  if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score += 1;
  if (/[0-9]/.test(value) && /[^A-Za-z0-9]/.test(value)) score += 1;

  return { valid: problems.length === 0, problems, score: Math.min(score, 4) };
}

export function isNonEmpty(value: string, min = 1): boolean {
  return value.trim().length >= min;
}

/** True when `start` is strictly before `end` and `start` is not in the past. */
export function isValidDateRange(start: string, end: string, now: Date = new Date()): boolean {
  const from = new Date(start);
  const to = new Date(end);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return false;
  if (from.getTime() >= to.getTime()) return false;

  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return from.getTime() >= todayUtc;
}
