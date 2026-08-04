/**
 * The negotiation policy.
 *
 * Deterministic on purpose. The previous version called `Math.random()` to
 * decide whether to accept a mid-range offer, which meant the same offer
 * could be accepted or countered on identical inputs — impossible to test,
 * and impossible for a renter to reason about. Every decision here is a
 * function of the numbers alone.
 */

export type NegotiationDecision = "accept" | "counter" | "decline";

export interface PolicyInput {
  offeredPrice: number;
  /** The listing's published daily rate. */
  basePrice: number;
  /** The agency's confidential floor. Never leaves the server. */
  minPrice: number;
  /** How many offers have already been exchanged. */
  roundCount: number;
}

export interface PolicyResult {
  decision: NegotiationDecision;
  /** Only meaningful when `decision` is `counter`. */
  counterPrice: number;
  /** Machine-readable reason, for logging and for the templated reply. */
  rationale: "at_or_above_target" | "meets_floor" | "below_floor" | "insulting" | "final_round";
}

/** Offers at or above this share of the list price are simply taken. */
const INSTANT_ACCEPT_RATIO = 0.9;
/** Below this share of the floor, the offer is not worth a counter. */
const INSULT_RATIO = 0.85;
/** After this many rounds the agency stops haggling and gives a final answer. */
export const MAX_ROUNDS = 6;

/**
 * Decides how the agency responds to an offer.
 *
 * The ladder, in order:
 *  1. within 10 % of list — accept, the haggling isn't worth the friction;
 *  2. at or above the floor — meet in the middle;
 *  3. below the floor but plausible — counter near the floor;
 *  4. far below the floor — decline.
 * On the last permitted round the agency stops splitting the difference and
 * either accepts an acceptable offer or declines.
 */
export function decideNegotiation(input: PolicyInput): PolicyResult {
  const { offeredPrice, basePrice, minPrice, roundCount } = input;
  const isFinalRound = roundCount >= MAX_ROUNDS;

  if (offeredPrice >= basePrice * INSTANT_ACCEPT_RATIO) {
    return { decision: "accept", counterPrice: offeredPrice, rationale: "at_or_above_target" };
  }

  if (offeredPrice >= minPrice) {
    if (isFinalRound) {
      // Out of rounds and the offer clears the floor: take it rather than
      // lose the booking over the last few dirhams.
      return { decision: "accept", counterPrice: offeredPrice, rationale: "final_round" };
    }
    return {
      decision: "counter",
      counterPrice: midpoint(offeredPrice, basePrice),
      rationale: "meets_floor",
    };
  }

  if (offeredPrice < minPrice * INSULT_RATIO) {
    return { decision: "decline", counterPrice: minPrice, rationale: "insulting" };
  }

  if (isFinalRound) {
    return { decision: "decline", counterPrice: minPrice, rationale: "final_round" };
  }

  // Below the floor but close: counter just above it, never at or below.
  return {
    decision: "counter",
    counterPrice: Math.max(minPrice, midpoint(minPrice, basePrice, 0.2)),
    rationale: "below_floor",
  };
}

/** Weighted midpoint, rounded to whole dirhams. */
function midpoint(low: number, high: number, weight = 0.5): number {
  return Math.round(low + (high - low) * weight);
}

/**
 * Guards the renter's side of an offer.
 * The floor is deliberately *not* checked here — revealing it through a
 * validation error would hand the renter the agency's bottom line.
 */
export function validateOffer(params: {
  offeredPrice: number;
  basePrice: number;
}): { valid: boolean; reason?: string } {
  if (!Number.isFinite(params.offeredPrice) || params.offeredPrice <= 0) {
    return { valid: false, reason: "Le prix proposé doit être positif." };
  }
  if (params.offeredPrice > params.basePrice) {
    return { valid: false, reason: "Votre offre dépasse déjà le prix catalogue." };
  }
  return { valid: true };
}

/** How long an open or accepted negotiation stays usable. */
export const NEGOTIATION_TTL_DAYS = 7;

export function negotiationExpiry(from: Date = new Date()): Date {
  return new Date(from.getTime() + NEGOTIATION_TTL_DAYS * 86_400_000);
}

export function isExpired(expiresAt: Date | null, now: Date = new Date()): boolean {
  return expiresAt !== null && expiresAt.getTime() <= now.getTime();
}
