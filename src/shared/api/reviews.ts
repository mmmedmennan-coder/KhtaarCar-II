import { api } from "./client";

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
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  summary: RatingSummary;
}

export interface PendingReview {
  bookingId: string;
  carLabel: string;
}

export interface ReviewFilters {
  carId?: string;
  agencyId?: string;
  userId?: string;
  direction?: ReviewDirection;
  minRating?: number;
  sort?: "recent" | "rating_desc" | "rating_asc";
  page?: number;
  pageSize?: number;
}

/**
 * Note there is no `update` or `delete`: reviews are non-editable by design,
 * per the product spec. An agency's only recourse is a single public reply.
 */
export const reviewsApi = {
  list: (filters: ReviewFilters = {}) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined && String(value) !== "") params.set(key, String(value));
    }
    const qs = params.toString();
    return api.get<ReviewList>(`/api/reviews${qs ? `?${qs}` : ""}`);
  },

  create: (input: { bookingId: string; rating: number; text: string }) =>
    api.post<Review>("/api/reviews", input),

  reply: (id: string, reply: string) => api.post<Review>(`/api/reviews/${id}/reply`, { reply }),

  pending: () => api.get<PendingReview[]>("/api/reviews/pending"),
};

/** Percentage width for each histogram bar, relative to the busiest bucket. */
export function histogramBars(summary: RatingSummary): Array<{ stars: number; count: number; pct: number }> {
  const max = Math.max(1, ...Object.values(summary.histogram));
  return [5, 4, 3, 2, 1].map((stars) => {
    const count = summary.histogram[String(stars) as "1" | "2" | "3" | "4" | "5"] ?? 0;
    return { stars, count, pct: Math.round((count / max) * 100) };
  });
}
