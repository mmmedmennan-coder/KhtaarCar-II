import { adminRepository } from "../repositories/admin.repository";
import { env } from "../lib/env";
import { COMMISSION_KEY, normaliseCommission } from "./admin-policy";

/**
 * Platform settings that an admin can change without a redeploy.
 *
 * The commission rate was previously read straight from
 * `PLATFORM_COMMISSION_PCT` at the moment a payout was written. That is
 * still the fallback — a fresh install with no settings row behaves exactly
 * as it did — but a stored value now wins, so changing the rate is a
 * back-office action with an author and a timestamp rather than an
 * infrastructure change.
 *
 * Note what this deliberately does *not* do: it never rewrites an existing
 * `Payout`. Each payout freezes the rate that applied when it was created,
 * so raising the commission tomorrow cannot retroactively take money from a
 * booking an agency already earned.
 */
export const settingsService = {
  /** The commission rate to apply to a payout being created right now. */
  async commissionPct(): Promise<number> {
    const row = await adminRepository.findSetting(COMMISSION_KEY);
    if (!row) return env.PLATFORM_COMMISSION_PCT;

    // The column is JSON, so a hand-edited row could hold anything. An
    // unusable value falls back to the env default rather than writing
    // NaN into every payout from here on.
    const raw = typeof row.value === "number" ? row.value : Number(row.value);
    if (!Number.isFinite(raw)) return env.PLATFORM_COMMISSION_PCT;

    return normaliseCommission(raw);
  },

  async setCommissionPct(pct: number, actorId: string): Promise<number> {
    const value = normaliseCommission(pct);
    await adminRepository.upsertSetting(COMMISSION_KEY, value, actorId);
    return value;
  },

  /** The rate plus its provenance, for the settings screen. */
  async commissionDetail(): Promise<{
    pct: number;
    source: "database" | "environment";
    updatedAt?: string;
    updatedById?: string;
  }> {
    const row = await adminRepository.findSetting(COMMISSION_KEY);
    if (!row) {
      return { pct: env.PLATFORM_COMMISSION_PCT, source: "environment" };
    }
    return {
      pct: await settingsService.commissionPct(),
      source: "database",
      updatedAt: row.updatedAt.toISOString(),
      ...(row.updatedById ? { updatedById: row.updatedById } : {}),
    };
  },
};
