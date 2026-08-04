import { describe, expect, it } from "vitest";
import {
  calculateBookingPrice,
  conflictingDays,
  countWeekendDays,
  isRangeAvailable,
  rentalDays,
  VAT_RATE,
  type PricingConfig,
} from "../../../server/src/services/pricing.service";

const config: PricingConfig = {
  pricePerDay: 400,
  weekendSurchargePct: 10,
  weeklyDiscountPct: 10,
  monthlyDiscountPct: 25,
  deliveryFee: 150,
};

/** 2026-08-03 is a Monday, so weekday-only windows are easy to reason about. */
const MONDAY = new Date("2026-08-03T00:00:00Z");
function daysAfter(base: Date, n: number): Date {
  return new Date(base.getTime() + n * 86_400_000);
}

describe("rentalDays", () => {
  it("counts whole days", () => {
    expect(rentalDays(MONDAY, daysAfter(MONDAY, 3))).toBe(3);
  });

  it("charges a full day for a same-day rental", () => {
    expect(rentalDays(MONDAY, new Date("2026-08-03T18:00:00Z"))).toBe(1);
  });

  it("rounds a partial day up", () => {
    expect(rentalDays(MONDAY, new Date("2026-08-04T01:00:00Z"))).toBe(2);
  });
});

describe("countWeekendDays", () => {
  it("finds no weekend in a Mon-Thu window", () => {
    expect(countWeekendDays(MONDAY, daysAfter(MONDAY, 4))).toBe(0);
  });

  it("counts the Saturday and Sunday in a full week", () => {
    expect(countWeekendDays(MONDAY, daysAfter(MONDAY, 7))).toBe(2);
  });

  it("counts a single weekend day", () => {
    const saturday = new Date("2026-08-08T00:00:00Z");
    expect(countWeekendDays(saturday, daysAfter(saturday, 1))).toBe(1);
  });
});

describe("calculateBookingPrice", () => {
  it("prices a plain three-weekday rental with VAT", () => {
    const result = calculateBookingPrice({
      config,
      startDate: MONDAY,
      endDate: daysAfter(MONDAY, 3),
      deliveryRequested: false,
    });

    expect(result.days).toBe(3);
    expect(result.baseSubtotal).toBe(1200);
    expect(result.weekendSurchargeTotal).toBe(0);
    expect(result.longTermDiscount).toBe(0);
    expect(result.discountTier).toBe("none");
    expect(result.deliveryFee).toBe(0);
    expect(result.taxes).toBe(Math.round(1200 * VAT_RATE));
    expect(result.totalPrice).toBe(1200 + 240);
  });

  it("adds the weekend surcharge per weekend day", () => {
    const result = calculateBookingPrice({
      config,
      startDate: new Date("2026-08-08T00:00:00Z"), // Sat
      endDate: new Date("2026-08-10T00:00:00Z"), // Mon
      deliveryRequested: false,
    });

    expect(result.weekendDays).toBe(2);
    expect(result.weekendSurchargeTotal).toBe(80); // 2 × 400 × 10%
  });

  it("applies the weekly discount from day 7", () => {
    const six = calculateBookingPrice({
      config,
      startDate: MONDAY,
      endDate: daysAfter(MONDAY, 6),
      deliveryRequested: false,
    });
    const seven = calculateBookingPrice({
      config,
      startDate: MONDAY,
      endDate: daysAfter(MONDAY, 7),
      deliveryRequested: false,
    });

    expect(six.discountTier).toBe("none");
    expect(seven.discountTier).toBe("weekly");
    expect(seven.longTermDiscount).toBe(Math.round(7 * 400 * 0.1));
  });

  it("applies the monthly discount from day 30, without stacking the weekly one", () => {
    const result = calculateBookingPrice({
      config,
      startDate: MONDAY,
      endDate: daysAfter(MONDAY, 30),
      deliveryRequested: false,
    });

    expect(result.discountTier).toBe("monthly");
    expect(result.longTermDiscount).toBe(Math.round(30 * 400 * 0.25));
  });

  it("adds the delivery fee only when delivery is requested", () => {
    const without = calculateBookingPrice({
      config,
      startDate: MONDAY,
      endDate: daysAfter(MONDAY, 2),
      deliveryRequested: false,
    });
    const withDelivery = calculateBookingPrice({
      config,
      startDate: MONDAY,
      endDate: daysAfter(MONDAY, 2),
      deliveryRequested: true,
    });

    expect(without.deliveryFee).toBe(0);
    // The fee is taxable, so the total rises by more than the fee itself.
    expect(withDelivery.deliveryFee).toBe(150);
    expect(withDelivery.totalPrice).toBe(without.totalPrice + Math.round(150 * (1 + VAT_RATE)));
  });

  it("honours per-vehicle rates instead of the platform defaults", () => {
    const result = calculateBookingPrice({
      config: { ...config, weekendSurchargePct: 50, weeklyDiscountPct: 0 },
      startDate: new Date("2026-08-08T00:00:00Z"),
      endDate: new Date("2026-08-15T00:00:00Z"),
      deliveryRequested: false,
    });

    expect(result.weekendSurchargeTotal).toBe(result.weekendDays * 400 * 0.5);
    expect(result.longTermDiscount).toBe(0);
  });

  it("never produces a negative taxable amount, even at a 100% discount", () => {
    const result = calculateBookingPrice({
      config: { ...config, monthlyDiscountPct: 100, weekendSurchargePct: 0 },
      startDate: MONDAY,
      endDate: daysAfter(MONDAY, 30),
      deliveryRequested: false,
    });

    expect(result.taxes).toBe(0);
    expect(result.totalPrice).toBe(0);
  });

  it("returns whole dirhams throughout — no fractional currency", () => {
    const result = calculateBookingPrice({
      config: { ...config, pricePerDay: 333, weekendSurchargePct: 7, weeklyDiscountPct: 13 },
      startDate: MONDAY,
      endDate: daysAfter(MONDAY, 9),
      deliveryRequested: true,
    });

    for (const value of Object.values(result)) {
      if (typeof value === "number") expect(Number.isInteger(value)).toBe(true);
    }
  });

  it("is deterministic — the quote a renter sees is the price they pay", () => {
    const args = {
      config,
      startDate: MONDAY,
      endDate: daysAfter(MONDAY, 12),
      deliveryRequested: true,
    };
    expect(calculateBookingPrice(args)).toEqual(calculateBookingPrice(args));
  });
});

describe("availability", () => {
  const blocked = ["2026-08-05", "2026-08-06"];

  it("accepts a window that misses every blocked day", () => {
    expect(isRangeAvailable(blocked, MONDAY, daysAfter(MONDAY, 2))).toBe(true);
  });

  it("rejects a window overlapping a blocked day", () => {
    expect(isRangeAvailable(blocked, MONDAY, daysAfter(MONDAY, 3))).toBe(false);
  });

  it("treats the end date as exclusive, so a return day frees the car", () => {
    // 3rd → 5th covers the 3rd and 4th only; the 5th is the return day.
    expect(isRangeAvailable(blocked, MONDAY, new Date("2026-08-05T00:00:00Z"))).toBe(true);
  });

  it("is always available when nothing is blocked", () => {
    expect(isRangeAvailable([], MONDAY, daysAfter(MONDAY, 60))).toBe(true);
  });

  it("reports exactly which days clash", () => {
    expect(conflictingDays(blocked, MONDAY, daysAfter(MONDAY, 5))).toEqual([
      "2026-08-05",
      "2026-08-06",
    ]);
  });
});
