import { describe, expect, it } from "vitest";
import {
  daysBetween,
  enumerateDays,
  formatDate,
  formatMAD,
  formatPricePerDay,
  formatRelative,
  initials,
  toIsoDay,
} from "../../../shared/format";

describe("formatMAD", () => {
  it("groups thousands with a space", () => {
    expect(formatMAD(78000)).toBe("78 000 MAD");
    expect(formatMAD(1234567)).toBe("1 234 567 MAD");
  });

  it("leaves small amounts ungrouped", () => {
    expect(formatMAD(0)).toBe("0 MAD");
    expect(formatMAD(999)).toBe("999 MAD");
  });

  it("rounds to whole dirhams", () => {
    expect(formatMAD(1200.4)).toBe("1 200 MAD");
    expect(formatMAD(1200.6)).toBe("1 201 MAD");
  });

  it("keeps the sign in front for refunds", () => {
    expect(formatMAD(-1500)).toBe("-1 500 MAD");
  });

  it("degrades gracefully on non-finite input", () => {
    expect(formatMAD(Number.NaN)).toBe("— MAD");
    expect(formatMAD(Number.POSITIVE_INFINITY)).toBe("— MAD");
  });

  it("suffixes per-day prices", () => {
    expect(formatPricePerDay(400)).toBe("400 MAD/jour");
  });
});

describe("daysBetween", () => {
  it("counts whole days", () => {
    expect(daysBetween("2026-08-01T00:00:00Z", "2026-08-04T00:00:00Z")).toBe(3);
  });

  it("treats a same-day rental as one day, never zero", () => {
    expect(daysBetween("2026-08-01T09:00:00Z", "2026-08-01T18:00:00Z")).toBe(1);
  });

  it("rounds partial days up — a 25h rental costs two days", () => {
    expect(daysBetween("2026-08-01T00:00:00Z", "2026-08-02T01:00:00Z")).toBe(2);
  });

  it("returns 0 for unparseable input rather than NaN", () => {
    expect(daysBetween("not-a-date", "2026-08-04")).toBe(0);
  });
});

describe("date formatting", () => {
  it("renders a French long date", () => {
    expect(formatDate("2026-08-04T00:00:00Z")).toContain("2026");
    expect(formatDate("2026-08-04T00:00:00Z")).toContain("4");
  });

  it("echoes the raw value when it can't parse", () => {
    expect(formatDate("garbage")).toBe("garbage");
  });

  it("normalises to an ISO day in UTC", () => {
    expect(toIsoDay("2026-08-04T23:30:00Z")).toBe("2026-08-04");
  });
});

describe("formatRelative", () => {
  const now = new Date("2026-08-04T12:00:00Z");

  it("labels the last minute as 'à l'instant'", () => {
    expect(formatRelative("2026-08-04T11:59:30Z", now)).toBe("à l'instant");
  });

  it("uses minutes, then hours, then days", () => {
    expect(formatRelative("2026-08-04T11:30:00Z", now)).toBe("il y a 30 min");
    expect(formatRelative("2026-08-04T06:00:00Z", now)).toBe("il y a 6 h");
    expect(formatRelative("2026-08-01T12:00:00Z", now)).toBe("il y a 3 j");
  });

  it("falls back to an absolute date beyond a month", () => {
    expect(formatRelative("2026-01-04T12:00:00Z", now)).toContain("2026");
  });
});

describe("initials", () => {
  it("takes first and last initials", () => {
    expect(initials("Mohammed Doae Malak")).toBe("MM");
    expect(initials("Yasmine Bennani")).toBe("YB");
  });

  it("uses the first two letters of a single name", () => {
    expect(initials("Yasmine")).toBe("YA");
  });

  it("never returns an empty label", () => {
    expect(initials("   ")).toBe("?");
  });
});

describe("enumerateDays", () => {
  it("lists days from start up to but excluding end", () => {
    expect(enumerateDays("2026-08-01T00:00:00Z", "2026-08-04T00:00:00Z")).toEqual([
      "2026-08-01",
      "2026-08-02",
      "2026-08-03",
    ]);
  });

  it("returns nothing when the range is empty or inverted", () => {
    expect(enumerateDays("2026-08-04T00:00:00Z", "2026-08-04T00:00:00Z")).toEqual([]);
    expect(enumerateDays("2026-08-05T00:00:00Z", "2026-08-01T00:00:00Z")).toEqual([]);
  });
});
