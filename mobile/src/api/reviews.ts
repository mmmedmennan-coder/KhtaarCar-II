import type { ApiClient } from "./client";

export type ReviewDirection = "renter_to_agency" | "agency_to_renter";

export interface Review {
  id: string;
  bookingId: string;
  direction: ReviewDirection;
  carId: string;
  agencyId: string;
  authorId: string;
  authorName: string;
  subjectUserId?: string;
  rating: number;
  text: string;
  reply?: string;
  repliedAt?: string;
  createdAt: string;
}

export interface RatingSummary {
  average: number;
  count: number;
  histogram: Record<"1" | "2" | "3" | "4" | "5", number>;
}

export interface ReviewList {
  items: Review[];
  total: number;
  summary: RatingSummary;
}

export interface PendingReview {
  bookingId: string;
  carLabel: string;
}

export function createReviewsApi(client: ApiClient) {
  return {
    list: (filters: { carId?: string; agencyId?: string; userId?: string } = {}) => {
      const parts = Object.entries(filters)
        .filter(([, v]) => v !== undefined && String(v) !== "")
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
      return client.get<ReviewList>(`/api/reviews${parts.length ? `?${parts.join("&")}` : ""}`);
    },

    create: (input: { bookingId: string; rating: number; text: string }) =>
      client.post<Review>("/api/reviews", input),

    reply: (id: string, reply: string) => client.post<Review>(`/api/reviews/${id}/reply`, { reply }),

    pending: () => client.get<PendingReview[]>("/api/reviews/pending"),
  };
}

export type ReviewsApi = ReturnType<typeof createReviewsApi>;

/** Mirrors the server's rule, so the button state matches the API's answer. */
export const MIN_REVIEW_LENGTH = 10;

export function validateReviewDraft(draft: { rating: number; text: string }): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!Number.isInteger(draft.rating) || draft.rating < 1 || draft.rating > 5) {
    errors.rating = "Choisissez une note de 1 à 5.";
  }
  if (draft.text.trim().length < MIN_REVIEW_LENGTH) {
    errors.text = `Votre avis doit contenir au moins ${MIN_REVIEW_LENGTH} caractères.`;
  }
  return errors;
}

/** Histogram bars, widest bucket at 100 %. */
export function histogramBars(
  summary: RatingSummary
): Array<{ stars: number; count: number; pct: number }> {
  const max = Math.max(1, ...Object.values(summary.histogram));
  return [5, 4, 3, 2, 1].map((stars) => {
    const count = summary.histogram[String(stars) as "1" | "2" | "3" | "4" | "5"] ?? 0;
    return { stars, count, pct: Math.round((count / max) * 100) };
  });
}
