import { describe, expect, it } from "vitest";
import {
  MIN_REVIEW_LENGTH,
  histogramBars,
  validateReviewDraft,
  type RatingSummary,
} from "../../../mobile/src/api/reviews";

describe("validateReviewDraft", () => {
  const good = { rating: 5, text: "Excellente expérience du début à la fin." };

  it("accepts a complete draft", () => {
    expect(validateReviewDraft(good)).toEqual({});
  });

  it("requires a star rating", () => {
    expect(validateReviewDraft({ ...good, rating: 0 }).rating).toBeDefined();
  });

  it("bounds the rating to 1-5 integers", () => {
    expect(validateReviewDraft({ ...good, rating: 6 }).rating).toBeDefined();
    expect(validateReviewDraft({ ...good, rating: -1 }).rating).toBeDefined();
    expect(validateReviewDraft({ ...good, rating: 4.5 }).rating).toBeDefined();
  });

  it("requires enough text to be worth reading", () => {
    expect(validateReviewDraft({ ...good, text: "bien" }).text).toBeDefined();
    expect(validateReviewDraft({ ...good, text: "a".repeat(MIN_REVIEW_LENGTH) }).text).toBeUndefined();
  });

  it("does not count surrounding whitespace toward the minimum", () => {
    expect(validateReviewDraft({ ...good, text: `   ${"a".repeat(5)}   ` }).text).toBeDefined();
  });

  it("reports every problem at once", () => {
    expect(Object.keys(validateReviewDraft({ rating: 0, text: "" })).sort()).toEqual([
      "rating",
      "text",
    ]);
  });
});

describe("histogramBars", () => {
  function summary(histogram: RatingSummary["histogram"]): RatingSummary {
    const count = Object.values(histogram).reduce((a, b) => a + b, 0);
    return { average: 0, count, histogram };
  }

  it("lists five buckets from 5 stars down to 1", () => {
    const bars = histogramBars(summary({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }));
    expect(bars.map((b) => b.stars)).toEqual([5, 4, 3, 2, 1]);
  });

  it("scales the busiest bucket to 100 %", () => {
    const bars = histogramBars(summary({ 1: 1, 2: 0, 3: 0, 4: 2, 5: 4 }));
    expect(bars.find((b) => b.stars === 5)!.pct).toBe(100);
    expect(bars.find((b) => b.stars === 4)!.pct).toBe(50);
    expect(bars.find((b) => b.stars === 1)!.pct).toBe(25);
  });

  it("renders an all-zero histogram without dividing by zero", () => {
    const bars = histogramBars(summary({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }));
    expect(bars.every((b) => b.pct === 0)).toBe(true);
  });

  it("keeps the raw counts alongside the percentages", () => {
    const bars = histogramBars(summary({ 1: 0, 2: 0, 3: 3, 4: 0, 5: 0 }));
    expect(bars.find((b) => b.stars === 3)).toEqual({ stars: 3, count: 3, pct: 100 });
  });
});
