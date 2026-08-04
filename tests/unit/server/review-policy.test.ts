import { describe, expect, it } from "vitest";
import {
  REVIEW_WINDOW_DAYS,
  canReply,
  canReview,
  directionFor,
  isReviewableStatus,
  ratingHistogram,
  recomputeAverage,
} from "../../../server/src/services/review-policy";

const NOW = new Date("2026-08-10T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

describe("isReviewableStatus", () => {
  it("allows rating a rental that actually happened", () => {
    for (const status of ["vehicle_picked_up", "payout_released", "completed"] as const) {
      expect(isReviewableStatus(status), status).toBe(true);
    }
  });

  it("refuses a rental that never happened", () => {
    for (const status of ["pending", "paid_reserved", "approved", "rejected", "cancelled"] as const) {
      expect(isReviewableStatus(status), status).toBe(false);
    }
  });
});

describe("canReview", () => {
  const base = {
    status: "completed" as const,
    endDate: daysAgo(2),
    alreadyReviewed: false,
    now: NOW,
  };

  it("allows a first review shortly after the rental", () => {
    expect(canReview(base).allowed).toBe(true);
  });

  it("refuses a cancelled booking", () => {
    const result = canReview({ ...base, status: "cancelled" });
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/qui a eu lieu/i);
  });

  it("refuses a booking the caller already rated", () => {
    const result = canReview({ ...base, alreadyReviewed: true });
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/déjà/i);
  });

  it("refuses once the review window has closed", () => {
    const result = canReview({ ...base, endDate: daysAgo(REVIEW_WINDOW_DAYS + 1) });
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain(String(REVIEW_WINDOW_DAYS));
  });

  it("allows a review on the last day of the window", () => {
    expect(canReview({ ...base, endDate: daysAgo(REVIEW_WINDOW_DAYS - 1) }).allowed).toBe(true);
  });

  it("checks the rental happened before checking the deadline", () => {
    // Both wrong: the more fundamental complaint should win.
    const result = canReview({
      ...base,
      status: "cancelled",
      endDate: daysAgo(REVIEW_WINDOW_DAYS + 5),
    });
    expect(result.reason).toMatch(/qui a eu lieu/i);
  });
});

describe("directionFor", () => {
  it("derives the direction from the actor, never from user input", () => {
    expect(directionFor("renter")).toBe("renter_to_agency");
    expect(directionFor("agency")).toBe("agency_to_renter");
  });
});

describe("recomputeAverage", () => {
  it("averages and rounds to one decimal", () => {
    expect(recomputeAverage(14, 3)).toBe(4.7);
    expect(recomputeAverage(9, 2)).toBe(4.5);
  });

  it("is zero with no reviews, never NaN", () => {
    expect(recomputeAverage(0, 0)).toBe(0);
    expect(recomputeAverage(10, 0)).toBe(0);
    expect(recomputeAverage(0, -1)).toBe(0);
  });

  it("keeps a perfect score exact", () => {
    expect(recomputeAverage(25, 5)).toBe(5);
  });
});

describe("ratingHistogram", () => {
  it("returns all five buckets even when empty", () => {
    expect(ratingHistogram([])).toEqual({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });
  });

  it("counts each star level", () => {
    expect(ratingHistogram([5, 5, 4, 1])).toEqual({ 1: 1, 2: 0, 3: 0, 4: 1, 5: 2 });
  });

  it("ignores out-of-range values rather than crashing", () => {
    expect(ratingHistogram([0, 6, 3])).toEqual({ 1: 0, 2: 0, 3: 1, 4: 0, 5: 0 });
  });

  it("adds up to the number of valid ratings", () => {
    const ratings = [1, 2, 2, 3, 4, 5, 5, 5];
    const total = Object.values(ratingHistogram(ratings)).reduce((a, b) => a + b, 0);
    expect(total).toBe(ratings.length);
  });
});

describe("canReply", () => {
  it("allows the first reply", () => {
    expect(canReply(null).allowed).toBe(true);
    expect(canReply("").allowed).toBe(true);
  });

  it("refuses a second reply", () => {
    const result = canReply("Merci pour votre retour.");
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/déjà répondu/i);
  });
});
