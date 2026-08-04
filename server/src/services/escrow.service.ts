import type { BookingStatus, PaymentStatus, PayoutStatus } from "@prisma/client";

/**
 * Escrow and payout arithmetic, as pure functions.
 *
 * The rule the architecture spec sets out: the renter pays in full at
 * booking, the platform holds the money, and it is released to the agency
 * either when the renter confirms pickup or 24 hours after the scheduled
 * pickup time — whichever comes first. Everything here is the maths and the
 * state machine for that; the service layer does the persistence.
 */

/** How long after the scheduled pickup the hold releases on its own. */
export const AUTO_RELEASE_HOURS = 24;

export interface CommissionSplit {
  grossAmount: number;
  commissionPct: number;
  commissionAmount: number;
  netAmount: number;
}

/**
 * Splits a gross amount into platform commission and agency net.
 *
 * Commission is rounded, and the net is the remainder rather than a second
 * rounding — so the two always add back to exactly the gross and no dirham
 * goes missing or appears from nowhere.
 */
export function splitCommission(grossAmount: number, commissionPct: number): CommissionSplit {
  const gross = Math.max(0, Math.round(grossAmount));
  const pct = Math.min(100, Math.max(0, commissionPct));
  const commissionAmount = Math.round(gross * (pct / 100));

  return {
    grossAmount: gross,
    commissionPct: pct,
    commissionAmount,
    netAmount: gross - commissionAmount,
  };
}

/**
 * When the hold should release on its own.
 * Measured from the scheduled pickup, not from booking time — a rental booked
 * three months out must not release the money the day after it was paid.
 */
export function autoReleaseTime(startDate: Date): Date {
  return new Date(startDate.getTime() + AUTO_RELEASE_HOURS * 3_600_000);
}

/** Money is only ever held for a card payment that actually went through. */
export function isHeld(paymentStatus: PaymentStatus): boolean {
  return paymentStatus === "held_escrow";
}

export interface ReleaseEligibility {
  eligible: boolean;
  /** Why not, in French, for the API response. */
  reason?: string;
  /** True when the renter confirmed pickup rather than the timer expiring. */
  viaPickupConfirmation: boolean;
}

/**
 * Whether a booking's held funds may be released right now.
 *
 * Deliberately strict: releasing early is unrecoverable — the agency has the
 * money and the renter may never have received the car.
 */
export function canRelease(params: {
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  startDate: Date;
  pickupConfirmedAt: Date | null;
  now: Date;
}): ReleaseEligibility {
  const { status, paymentStatus, startDate, pickupConfirmedAt, now } = params;

  if (paymentStatus === "payout_released") {
    return { eligible: false, reason: "Le versement a déjà été effectué.", viaPickupConfirmation: false };
  }
  if (paymentStatus === "refunded") {
    return { eligible: false, reason: "Cette réservation a été remboursée.", viaPickupConfirmation: false };
  }
  if (!isHeld(paymentStatus)) {
    return {
      eligible: false,
      reason: "Aucun fonds n'est séquestré pour cette réservation.",
      viaPickupConfirmation: false,
    };
  }
  if (status === "cancelled" || status === "rejected") {
    return { eligible: false, reason: "Cette réservation a été annulée.", viaPickupConfirmation: false };
  }

  if (pickupConfirmedAt !== null) {
    return { eligible: true, viaPickupConfirmation: true };
  }

  if (now.getTime() >= autoReleaseTime(startDate).getTime()) {
    return { eligible: true, viaPickupConfirmation: false };
  }

  return {
    eligible: false,
    reason: `Les fonds seront libérés ${AUTO_RELEASE_HOURS} h après l'heure de prise en charge.`,
    viaPickupConfirmation: false,
  };
}

/** Only the renter, and only once the rental has actually started. */
export function canConfirmPickup(params: {
  status: BookingStatus;
  startDate: Date;
  pickupConfirmedAt: Date | null;
  now: Date;
}): { allowed: boolean; reason?: string } {
  if (params.pickupConfirmedAt !== null) {
    return { allowed: false, reason: "La prise en charge a déjà été confirmée." };
  }
  if (params.status === "cancelled" || params.status === "rejected") {
    return { allowed: false, reason: "Cette réservation a été annulée." };
  }
  if (params.status === "pending") {
    return { allowed: false, reason: "Cette demande n'a pas encore été validée par l'agence." };
  }
  if (params.now.getTime() < params.startDate.getTime()) {
    return { allowed: false, reason: "La période de location n'a pas encore commencé." };
  }
  return { allowed: true };
}

/** The booking status a successful release moves the booking into. */
export function statusAfterRelease(): { status: BookingStatus; paymentStatus: PaymentStatus } {
  return { status: "payout_released", paymentStatus: "payout_released" };
}

/** An admin may only reverse a payout that actually went out. */
export function canReverse(payoutStatus: PayoutStatus): { allowed: boolean; reason?: string } {
  if (payoutStatus === "released") return { allowed: true };
  return { allowed: false, reason: "Seul un versement effectué peut être annulé." };
}
