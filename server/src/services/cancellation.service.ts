import type { BookingStatus, PaymentStatus } from "@prisma/client";

/**
 * Cancellation and refund policy.
 *
 * Pure functions over plain data so every branch — who may cancel, in what
 * state, and for how much back — is unit-testable and identical wherever it
 * is asked. The service layer applies the result; it never re-derives it.
 */

export interface CancellationPolicy {
  /** Percentage refunded when cancelling outside the free window. */
  refundPct: number;
  /** Hours before pickup after which the booking becomes non-refundable. */
  cutoffHours: number;
}

export type CancellationTier = "full" | "partial" | "none";

export interface RefundDecision {
  tier: CancellationTier;
  refundAmount: number;
  /** French, shown to the user before they confirm. */
  explanation: string;
}

/** Bookings past this point involve a car that has physically moved. */
const NON_CANCELLABLE: readonly BookingStatus[] = [
  "vehicle_picked_up",
  "payout_released",
  "completed",
  "cancelled",
  "rejected",
];

export function isCancellable(status: BookingStatus): boolean {
  return !NON_CANCELLABLE.includes(status);
}

/**
 * How much comes back, given when the renter cancels relative to pickup.
 *
 * Three tiers:
 *  - more than 7 days out: full refund, no questions;
 *  - between 7 days and the vehicle's cutoff: the agency's stated percentage;
 *  - inside the cutoff: nothing, which is what the renter agreed to at checkout.
 */
export const FREE_CANCELLATION_HOURS = 168; // 7 days

export function computeRefund(params: {
  amountPaid: number;
  startDate: Date;
  now: Date;
  policy: CancellationPolicy;
  paymentStatus: PaymentStatus;
}): RefundDecision {
  const { amountPaid, startDate, now, policy, paymentStatus } = params;

  // Nothing was ever taken, so there is nothing to give back. Cancelling is
  // still allowed — it just isn't a refund.
  if (paymentStatus === "unpaid" || amountPaid <= 0) {
    return {
      tier: "full",
      refundAmount: 0,
      explanation: "Aucun paiement n'a été effectué : aucun remboursement n'est nécessaire.",
    };
  }

  if (paymentStatus === "refunded") {
    return {
      tier: "none",
      refundAmount: 0,
      explanation: "Cette réservation a déjà été remboursée.",
    };
  }

  const hoursUntilPickup = (startDate.getTime() - now.getTime()) / 3_600_000;

  if (hoursUntilPickup >= FREE_CANCELLATION_HOURS) {
    return {
      tier: "full",
      refundAmount: amountPaid,
      explanation: "Annulation gratuite : plus de 7 jours avant le départ.",
    };
  }

  if (hoursUntilPickup >= policy.cutoffHours) {
    const refundAmount = Math.round(amountPaid * (policy.refundPct / 100));
    return {
      tier: refundAmount > 0 ? "partial" : "none",
      refundAmount,
      explanation: `Annulation à moins de 7 jours du départ : ${policy.refundPct} % remboursés.`,
    };
  }

  return {
    tier: "none",
    refundAmount: 0,
    explanation: `Annulation à moins de ${policy.cutoffHours} h du départ : non remboursable.`,
  };
}

/**
 * The payment status a booking lands in once cancelled.
 * A partial refund is still recorded as `refunded`; the exact amount lives
 * on the booking, so the two together tell the whole story.
 */
export function paymentStatusAfterCancellation(
  current: PaymentStatus,
  refundAmount: number
): PaymentStatus {
  if (current === "unpaid") return "unpaid";
  return refundAmount > 0 ? "refunded" : current;
}
