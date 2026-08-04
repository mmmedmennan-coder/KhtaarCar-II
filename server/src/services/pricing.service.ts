export interface PriceBreakdown {
  days: number;
  baseSubtotal: number;
  weekendSurchargeTotal: number;
  deliveryFee: number;
  longTermDiscount: number;
  taxes: number;
  totalPrice: number;
}

const WEEKEND_SURCHARGE_RATE = 0.1; // +10%/day on Sat/Sun
const WEEKLY_DISCOUNT_RATE = 0.1; // 7-29 days
const MONTHLY_DISCOUNT_RATE = 0.25; // 30+ days
const DELIVERY_FEE_MAD = 150;
const VAT_RATE = 0.2; // Moroccan VAT

/**
 * Computes the full price breakdown for a rental. Used by both the booking
 * creation flow and the standalone "preview my price" endpoint, so the
 * numbers a renter previews always match what they're actually charged.
 */
export function calculateBookingPrice(params: {
  pricePerDay: number;
  startDate: Date;
  endDate: Date;
  deliveryRequested: boolean;
}): PriceBreakdown {
  const { pricePerDay, startDate, endDate, deliveryRequested } = params;

  const days = Math.max(
    1,
    Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24))
  );
  const baseSubtotal = days * pricePerDay;

  let weekendSurchargeTotal = 0;
  const cursor = new Date(startDate);
  for (let i = 0; i < days; i++) {
    const dayOfWeek = cursor.getDay();
    if (dayOfWeek === 0 || dayOfWeek === 6) {
      weekendSurchargeTotal += Math.round(pricePerDay * WEEKEND_SURCHARGE_RATE);
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  let longTermDiscount = 0;
  if (days >= 30) {
    longTermDiscount = Math.round(baseSubtotal * MONTHLY_DISCOUNT_RATE);
  } else if (days >= 7) {
    longTermDiscount = Math.round(baseSubtotal * WEEKLY_DISCOUNT_RATE);
  }

  const deliveryFee = deliveryRequested ? DELIVERY_FEE_MAD : 0;
  const taxableAmount = Math.max(
    0,
    baseSubtotal + weekendSurchargeTotal + deliveryFee - longTermDiscount
  );
  const taxes = Math.round(taxableAmount * VAT_RATE);

  return {
    days,
    baseSubtotal,
    weekendSurchargeTotal,
    deliveryFee,
    longTermDiscount,
    taxes,
    totalPrice: taxableAmount + taxes,
  };
}
