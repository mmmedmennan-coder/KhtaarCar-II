import type { BookingStatus, PayoutStatus } from "@prisma/client";

/**
 * Pure aggregation helpers for the platform dashboard.
 *
 * The database does the grouping; these functions do the arithmetic and the
 * shaping. Splitting them apart means the revenue numbers — the ones an
 * accountant will eventually ask about — are testable without a database.
 */

export interface StatusBucket<S extends string> {
  status: S;
  count: number;
  amount: number;
}

/**
 * Turns sparse `GROUP BY` output into a dense record.
 *
 * Postgres returns no row for a status nothing is in, which would render as
 * a missing card rather than a zero. Every known status always appears.
 */
export function densify<S extends string>(
  all: readonly S[],
  rows: readonly StatusBucket<S>[]
): Record<S, { count: number; amount: number }> {
  const out = {} as Record<S, { count: number; amount: number }>;
  for (const status of all) out[status] = { count: 0, amount: 0 };
  for (const row of rows) {
    if (row.status in out) out[row.status] = { count: row.count, amount: row.amount };
  }
  return out;
}

export const BOOKING_STATUSES: readonly BookingStatus[] = [
  "pending",
  "paid_reserved",
  "approved",
  "rejected",
  "vehicle_picked_up",
  "payout_released",
  "completed",
  "cancelled",
];

export const PAYOUT_STATUSES: readonly PayoutStatus[] = [
  "pending",
  "released",
  "failed",
  "reversed",
];

/** Bookings that represent money actually taken from a renter. */
const EARNING_STATUSES: readonly BookingStatus[] = [
  "paid_reserved",
  "approved",
  "vehicle_picked_up",
  "payout_released",
  "completed",
];

export interface RevenueSummary {
  /** Gross merchandise value: everything renters paid for live bookings. */
  gmv: number;
  /** The platform's cut of it. */
  commission: number;
  /** What agencies are owed or have been paid. */
  agencyNet: number;
  /** Commission on money still sitting in escrow — earned, not banked. */
  pendingCommission: number;
  /** Commission on payouts already released — banked. */
  releasedCommission: number;
  /** Reversed payouts are excluded from every figure above. */
  reversedAmount: number;
  bookingsCounted: number;
}

export interface PayoutRow {
  status: PayoutStatus;
  count: number;
  gross: number;
  commission: number;
  net: number;
}

/**
 * Rolls payout rows into the platform's revenue picture.
 *
 * `reversed` and `failed` payouts are deliberately excluded from GMV and
 * commission: a reversed payout is money that went back, and counting it as
 * revenue would overstate what the platform actually earned. It is reported
 * separately so it is visible rather than silently dropped.
 */
export function buildRevenueSummary(rows: readonly PayoutRow[]): RevenueSummary {
  const summary: RevenueSummary = {
    gmv: 0,
    commission: 0,
    agencyNet: 0,
    pendingCommission: 0,
    releasedCommission: 0,
    reversedAmount: 0,
    bookingsCounted: 0,
  };

  for (const row of rows) {
    if (row.status === "reversed") {
      summary.reversedAmount += row.gross;
      continue;
    }
    if (row.status === "failed") continue;

    summary.gmv += row.gross;
    summary.commission += row.commission;
    summary.agencyNet += row.net;
    summary.bookingsCounted += row.count;

    if (row.status === "released") summary.releasedCommission += row.commission;
    if (row.status === "pending") summary.pendingCommission += row.commission;
  }

  return summary;
}

/** The statuses whose bookings count toward volume, exported for the query. */
export function earningBookingStatuses(): BookingStatus[] {
  return [...EARNING_STATUSES];
}

/**
 * Share of bookings that ended in a cancellation, as a percentage.
 *
 * Returns 0 rather than NaN when there are no bookings at all — a brand-new
 * platform has no cancellation problem, and `NaN%` on a dashboard is worse
 * than useless.
 */
export function cancellationRate(counts: Record<BookingStatus, { count: number }>): number {
  const total = BOOKING_STATUSES.reduce((sum, s) => sum + (counts[s]?.count ?? 0), 0);
  if (total === 0) return 0;
  const cancelled = (counts.cancelled?.count ?? 0) + (counts.rejected?.count ?? 0);
  return Math.round((cancelled / total) * 1000) / 10;
}

/**
 * Converts a `from`/`to` pair into a Prisma date filter.
 *
 * An open-ended range is legitimate ("everything since launch"), so an
 * absent bound stays absent rather than defaulting to an arbitrary window.
 * An inverted range is a caller error and is reported as one.
 */
export function dateRangeFilter(range: { from?: Date; to?: Date }): { gte?: Date; lte?: Date } {
  if (range.from && range.to && range.from > range.to) {
    throw new RangeError("La date de début est postérieure à la date de fin.");
  }
  return {
    ...(range.from ? { gte: range.from } : {}),
    ...(range.to ? { lte: range.to } : {}),
  };
}
