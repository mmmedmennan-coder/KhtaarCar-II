import { describe, expect, it } from "vitest";
import type { BookingStatus } from "@prisma/client";
import {
  BOOKING_STATUSES,
  buildRevenueSummary,
  cancellationRate,
  dateRangeFilter,
  densify,
  earningBookingStatuses,
  type PayoutRow,
} from "../../../server/src/services/admin-analytics";

describe("densify", () => {
  it("fills in every status the query returned nothing for", () => {
    const result = densify(["a", "b", "c"] as const, [{ status: "b", count: 2, amount: 400 }]);
    expect(result).toEqual({
      a: { count: 0, amount: 0 },
      b: { count: 2, amount: 400 },
      c: { count: 0, amount: 0 },
    });
  });

  it("ignores a status that is not in the known set", () => {
    const result = densify(["a"] as const, [
      { status: "a", count: 1, amount: 10 },
      { status: "z" as "a", count: 9, amount: 99 },
    ]);
    expect(result).toEqual({ a: { count: 1, amount: 10 } });
  });
});

describe("buildRevenueSummary", () => {
  const rows: PayoutRow[] = [
    { status: "pending", count: 2, gross: 2000, commission: 240, net: 1760 },
    { status: "released", count: 3, gross: 3000, commission: 360, net: 2640 },
    { status: "reversed", count: 1, gross: 500, commission: 60, net: 440 },
    { status: "failed", count: 1, gross: 700, commission: 84, net: 616 },
  ];

  it("sums the live payouts into GMV, commission and agency net", () => {
    const summary = buildRevenueSummary(rows);
    expect(summary.gmv).toBe(5000);
    expect(summary.commission).toBe(600);
    expect(summary.agencyNet).toBe(4400);
    expect(summary.bookingsCounted).toBe(5);
  });

  it("excludes reversed money from revenue and reports it separately", () => {
    // A reversed payout is money that went back to a renter; counting it as
    // revenue would overstate what the platform actually earned.
    const summary = buildRevenueSummary(rows);
    expect(summary.reversedAmount).toBe(500);
    // 5000, not 5500: the reversed 500 is reported but not counted.
    expect(summary.gmv).toBe(5000);
  });

  it("excludes failed payouts entirely", () => {
    const withoutFailed = buildRevenueSummary(rows.filter((r) => r.status !== "failed"));
    expect(withoutFailed.gmv).toBe(buildRevenueSummary(rows).gmv);
  });

  it("keeps banked and held commission apart", () => {
    const summary = buildRevenueSummary(rows);
    expect(summary.releasedCommission).toBe(360);
    expect(summary.pendingCommission).toBe(240);
    expect(summary.releasedCommission + summary.pendingCommission).toBe(summary.commission);
  });

  it("returns all zeroes for an empty platform", () => {
    expect(buildRevenueSummary([])).toEqual({
      gmv: 0,
      commission: 0,
      agencyNet: 0,
      pendingCommission: 0,
      releasedCommission: 0,
      reversedAmount: 0,
      bookingsCounted: 0,
    });
  });

  it("reconciles: gross always equals commission plus net", () => {
    const summary = buildRevenueSummary(rows);
    expect(summary.commission + summary.agencyNet).toBe(summary.gmv);
  });
});

describe("cancellationRate", () => {
  function counts(overrides: Partial<Record<BookingStatus, number>>) {
    const out = {} as Record<BookingStatus, { count: number }>;
    for (const status of BOOKING_STATUSES) out[status] = { count: overrides[status] ?? 0 };
    return out;
  }

  it("counts cancellations and rejections against the total", () => {
    expect(cancellationRate(counts({ completed: 6, cancelled: 3, rejected: 1 }))).toBe(40);
  });

  it("returns 0 rather than NaN when there are no bookings", () => {
    expect(cancellationRate(counts({}))).toBe(0);
  });

  it("rounds to one decimal", () => {
    expect(cancellationRate(counts({ completed: 2, cancelled: 1 }))).toBe(33.3);
  });

  it("reaches 100 when everything fell through", () => {
    expect(cancellationRate(counts({ cancelled: 4 }))).toBe(100);
  });
});

describe("dateRangeFilter", () => {
  const from = new Date("2026-01-01T00:00:00Z");
  const to = new Date("2026-02-01T00:00:00Z");

  it("builds a bounded range", () => {
    expect(dateRangeFilter({ from, to })).toEqual({ gte: from, lte: to });
  });

  it("leaves an absent bound absent — an open range is legitimate", () => {
    expect(dateRangeFilter({ from })).toEqual({ gte: from });
    expect(dateRangeFilter({ to })).toEqual({ lte: to });
    expect(dateRangeFilter({})).toEqual({});
  });

  it("refuses an inverted range", () => {
    expect(() => dateRangeFilter({ from: to, to: from })).toThrow(RangeError);
  });

  it("accepts a zero-width range", () => {
    expect(dateRangeFilter({ from, to: from })).toEqual({ gte: from, lte: from });
  });
});

describe("earningBookingStatuses", () => {
  it("excludes the statuses where no money was taken", () => {
    const statuses = earningBookingStatuses();
    expect(statuses).not.toContain("pending");
    expect(statuses).not.toContain("cancelled");
    expect(statuses).not.toContain("rejected");
    expect(statuses).toContain("completed");
    expect(statuses).toContain("paid_reserved");
  });

  it("returns a fresh array so a caller cannot mutate the constant", () => {
    const first = earningBookingStatuses();
    first.push("cancelled");
    expect(earningBookingStatuses()).not.toContain("cancelled");
  });
});
