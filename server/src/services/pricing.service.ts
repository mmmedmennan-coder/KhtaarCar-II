import { enumerateDays } from "../../../shared/format";

/**
 * The pricing engine.
 *
 * One function computes the number a renter previews and the number they are
 * actually charged, so the two can never disagree. Every rate is per-vehicle
 * and configured by the agency; the constants here are only the platform
 * defaults used when a listing doesn't override them.
 */

export interface PricingConfig {
  pricePerDay: number;
  /** Extra charged per Saturday/Sunday, as a percentage of the daily rate. */
  weekendSurchargePct: number;
  /** Discount from 7 days, as a percentage of the base subtotal. */
  weeklyDiscountPct: number;
  /** Discount from 30 days. Supersedes the weekly rate, never stacks. */
  monthlyDiscountPct: number;
  deliveryFee: number;
}

export interface PriceBreakdown {
  days: number;
  pricePerDay: number;
  baseSubtotal: number;
  weekendSurchargeTotal: number;
  weekendDays: number;
  longTermDiscount: number;
  /** Which tier applied, so the UI can label it honestly. */
  discountTier: "none" | "weekly" | "monthly";
  deliveryFee: number;
  taxes: number;
  totalPrice: number;
}

/** Moroccan VAT on rental services. */
export const VAT_RATE = 0.2;

export const DEFAULT_PRICING = {
  weekendSurchargePct: 10,
  weeklyDiscountPct: 10,
  monthlyDiscountPct: 25,
  deliveryFee: 150,
} as const;

/** Whole rental days, always at least one — a same-day rental still costs a day. */
export function rentalDays(startDate: Date, endDate: Date): number {
  const ms = endDate.getTime() - startDate.getTime();
  if (!Number.isFinite(ms)) return 0;
  return Math.max(1, Math.ceil(ms / 86_400_000));
}

/** Saturdays and Sundays covered by the rental, counted in UTC. */
export function countWeekendDays(startDate: Date, endDate: Date): number {
  const days = rentalDays(startDate, endDate);
  let count = 0;
  const cursor = new Date(
    Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth(), startDate.getUTCDate())
  );
  for (let i = 0; i < days; i++) {
    const dow = cursor.getUTCDay();
    if (dow === 0 || dow === 6) count += 1;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return count;
}

export function calculateBookingPrice(params: {
  config: PricingConfig;
  startDate: Date;
  endDate: Date;
  deliveryRequested: boolean;
}): PriceBreakdown {
  const { config, startDate, endDate, deliveryRequested } = params;
  const pricePerDay = Math.max(0, Math.round(config.pricePerDay));

  const days = rentalDays(startDate, endDate);
  const baseSubtotal = days * pricePerDay;

  const weekendDays = countWeekendDays(startDate, endDate);
  const weekendSurchargeTotal = Math.round(
    weekendDays * pricePerDay * (config.weekendSurchargePct / 100)
  );

  // Tiers never stack: a 45-day rental gets the monthly rate only, which is
  // always the better of the two.
  let discountTier: PriceBreakdown["discountTier"] = "none";
  let longTermDiscount = 0;
  if (days >= 30) {
    discountTier = "monthly";
    longTermDiscount = Math.round(baseSubtotal * (config.monthlyDiscountPct / 100));
  } else if (days >= 7) {
    discountTier = "weekly";
    longTermDiscount = Math.round(baseSubtotal * (config.weeklyDiscountPct / 100));
  }

  const deliveryFee = deliveryRequested ? Math.max(0, Math.round(config.deliveryFee)) : 0;

  // A discount can never push the taxable amount below zero, which would
  // turn VAT into a credit.
  const taxableAmount = Math.max(
    0,
    baseSubtotal + weekendSurchargeTotal + deliveryFee - longTermDiscount
  );
  const taxes = Math.round(taxableAmount * VAT_RATE);

  return {
    days,
    pricePerDay,
    baseSubtotal,
    weekendSurchargeTotal,
    weekendDays,
    longTermDiscount,
    discountTier,
    deliveryFee,
    taxes,
    totalPrice: taxableAmount + taxes,
  };
}

/**
 * Whether the requested window is bookable against a listing's blocked days.
 * The end date is exclusive: returning a car on the 8th leaves the 8th free
 * for the next renter.
 */
export function isRangeAvailable(
  blockedDates: readonly string[],
  startDate: Date,
  endDate: Date
): boolean {
  if (blockedDates.length === 0) return true;
  const blocked = new Set(blockedDates);
  return !enumerateDays(startDate, endDate).some((day) => blocked.has(day));
}

/** The subset of requested days that are already blocked — for error messages. */
export function conflictingDays(
  blockedDates: readonly string[],
  startDate: Date,
  endDate: Date
): string[] {
  const blocked = new Set(blockedDates);
  return enumerateDays(startDate, endDate).filter((day) => blocked.has(day));
}
