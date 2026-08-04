/**
 * Presentation helpers shared by the web and mobile clients.
 *
 * Platform-agnostic on purpose: no DOM, no React Native, no Intl locale
 * assumptions beyond `fr-MA`, so both apps render identical strings and the
 * logic can be unit-tested in plain Node.
 */

/** Formats an integer amount of MAD, e.g. `78000` -> `78 000 MAD`. */
export function formatMAD(amount: number): string {
  if (!Number.isFinite(amount)) return "— MAD";
  const rounded = Math.round(amount);
  const sign = rounded < 0 ? "-" : "";
  // Plain ASCII space as the thousands separator: French convention wants a
  // narrow no-break space, but that character breaks copy-paste, search and
  // CSV export for users, which matters more here than typographic purity.
  const grouped = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${sign}${grouped} MAD`;
}

/** Formats a per-day price, e.g. `400 MAD/jour`. */
export function formatPricePerDay(amount: number): string {
  return `${formatMAD(amount)}/jour`;
}

/**
 * Whole rental days between two dates, always at least 1.
 * A same-day rental is one day, not zero.
 */
export function daysBetween(start: Date | string, end: Date | string): number {
  const a = typeof start === "string" ? new Date(start) : start;
  const b = typeof end === "string" ? new Date(end) : end;
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 0;
  const ms = b.getTime() - a.getTime();
  return Math.max(1, Math.ceil(ms / 86_400_000));
}

/** `2026-08-04` -> `4 août 2026`. Falls back to the raw ISO on bad input. */
export function formatDate(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("fr-MA", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

/** `2026-08-04T14:30:00Z` -> `4 août 2026 à 14:30`. */
export function formatDateTime(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("fr-MA", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(date);
}

/** Short relative label used in feeds and notification lists. */
export function formatRelative(value: Date | string, now: Date = new Date()): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return String(value);

  const seconds = Math.round((now.getTime() - date.getTime()) / 1000);
  if (seconds < 60) return "à l'instant";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `il y a ${days} j`;
  return formatDate(date);
}

/** `Mohammed Doae` -> `MD`. Used by avatars on both clients. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

/** ISO `YYYY-MM-DD` in UTC — the canonical form for blocked-date sets. */
export function toIsoDay(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

/** Every `YYYY-MM-DD` from `start` up to but excluding `end`. */
export function enumerateDays(start: Date | string, end: Date | string): string[] {
  const from = typeof start === "string" ? new Date(start) : new Date(start.getTime());
  const to = typeof end === "string" ? new Date(end) : end;
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return [];

  const out: string[] = [];
  const cursor = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  while (cursor.getTime() < to.getTime()) {
    out.push(toIsoDay(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return out;
}
