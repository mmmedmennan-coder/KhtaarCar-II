import type { BookingStatus, ReviewDirection } from "@prisma/client";

/**
 * Who may review what, and when.
 *
 * Pure functions so every rule is testable without a database. The rule the
 * spec sets out is short — "after rental, mutual review, non-editable" — but
 * each clause carries weight, so each is expressed explicitly here.
 */

/**
 * A rental has to have actually happened before it can be rated.
 *
 * `vehicle_picked_up` counts: the renter has the car and can speak to its
 * condition. A cancelled or rejected booking never does, no matter how
 * strongly either party feels about it.
 */
const REVIEWABLE_STATUSES: readonly BookingStatus[] = [
  "vehicle_picked_up",
  "payout_released",
  "completed",
];

export function isReviewableStatus(status: BookingStatus): boolean {
  return REVIEWABLE_STATUSES.includes(status);
}

/** How long after the rental a review may still be left. */
export const REVIEW_WINDOW_DAYS = 60;

export interface ReviewEligibility {
  allowed: boolean;
  reason?: string;
}

export function canReview(params: {
  status: BookingStatus;
  endDate: Date;
  alreadyReviewed: boolean;
  now?: Date;
}): ReviewEligibility {
  const now = params.now ?? new Date();

  if (!isReviewableStatus(params.status)) {
    return {
      allowed: false,
      reason: "Vous ne pouvez évaluer qu'une location qui a eu lieu.",
    };
  }
  if (params.alreadyReviewed) {
    return { allowed: false, reason: "Vous avez déjà évalué cette location." };
  }

  const deadline = params.endDate.getTime() + REVIEW_WINDOW_DAYS * 86_400_000;
  if (now.getTime() > deadline) {
    return {
      allowed: false,
      reason: `Le délai de ${REVIEW_WINDOW_DAYS} jours pour évaluer cette location est dépassé.`,
    };
  }

  return { allowed: true };
}

/** Which direction a given actor's review takes. */
export function directionFor(role: "renter" | "agency"): ReviewDirection {
  return role === "renter" ? "renter_to_agency" : "agency_to_renter";
}

/**
 * Recomputes a rolling average.
 *
 * Rounded to one decimal because that is what is displayed; storing more
 * precision than is ever shown invites the average and the star rating to
 * disagree at the boundary.
 */
export function recomputeAverage(sum: number, count: number): number {
  if (count <= 0) return 0;
  return Math.round((sum / count) * 10) / 10;
}

/**
 * Distribution of 1-5 star counts, for the histogram on a profile.
 * Always returns all five buckets so the UI can render an empty one.
 */
export function ratingHistogram(ratings: readonly number[]): Record<1 | 2 | 3 | 4 | 5, number> {
  const buckets: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const rating of ratings) {
    if (rating >= 1 && rating <= 5) {
      buckets[Math.round(rating) as 1 | 2 | 3 | 4 | 5] += 1;
    }
  }
  return buckets;
}

/**
 * Whether a reply may still be posted.
 * One reply per review — an agency answering its own answer turns a review
 * thread into a debate, which helps nobody reading it later.
 */
export function canReply(existingReply: string | null): ReviewEligibility {
  if (existingReply !== null && existingReply.length > 0) {
    return { allowed: false, reason: "Vous avez déjà répondu à cet avis." };
  }
  return { allowed: true };
}
