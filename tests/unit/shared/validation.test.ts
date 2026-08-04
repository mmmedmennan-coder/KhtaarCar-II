import { describe, expect, it } from "vitest";
import {
  checkPassword,
  isNonEmpty,
  isValidDateRange,
  isValidEmail,
  isValidMoroccanPhone,
  normalizeMoroccanPhone,
} from "../../../shared/validation";

describe("isValidEmail", () => {
  it("accepts ordinary addresses", () => {
    expect(isValidEmail("yasmine@khtaarcar.ma")).toBe(true);
    expect(isValidEmail("  yasmine+test@sub.domain.co  ")).toBe(true);
  });

  it("rejects malformed addresses", () => {
    for (const bad of ["", "yasmine", "yasmine@", "@khtaarcar.ma", "a b@c.ma", "a@b", "a@@b.ma"]) {
      expect(isValidEmail(bad), bad).toBe(false);
    }
  });

  it("rejects addresses past the RFC length limit", () => {
    expect(isValidEmail(`${"a".repeat(250)}@b.ma`)).toBe(false);
  });
});

describe("Moroccan phone numbers", () => {
  it("accepts both national and international forms", () => {
    expect(isValidMoroccanPhone("+212612345678")).toBe(true);
    expect(isValidMoroccanPhone("0612345678")).toBe(true);
    expect(isValidMoroccanPhone("06 12 34 56 78")).toBe(true);
    expect(isValidMoroccanPhone("06-12-34-56-78")).toBe(true);
  });

  it("rejects wrong prefixes and lengths", () => {
    expect(isValidMoroccanPhone("0412345678")).toBe(false); // no such mobile prefix
    expect(isValidMoroccanPhone("061234567")).toBe(false); // one digit short
    expect(isValidMoroccanPhone("06123456789")).toBe(false); // one digit long
    expect(isValidMoroccanPhone("+33612345678")).toBe(false); // French number
  });

  it("normalises to the international form", () => {
    expect(normalizeMoroccanPhone("06 12 34 56 78")).toBe("+212612345678");
    expect(normalizeMoroccanPhone("+212612345678")).toBe("+212612345678");
  });
});

describe("checkPassword", () => {
  it("accepts a password meeting every server rule", () => {
    const result = checkPassword("Passw0rd!");
    expect(result.valid).toBe(true);
    expect(result.problems).toEqual([]);
  });

  it("reports each missing rule in French", () => {
    const result = checkPassword("short");
    expect(result.valid).toBe(false);
    expect(result.problems).toEqual([
      "Au moins 8 caractères.",
      "Au moins une majuscule.",
      "Au moins un chiffre.",
    ]);
  });

  it("scores strength between 0 and 4", () => {
    expect(checkPassword("a").score).toBe(0);
    expect(checkPassword("Passw0rd!VeryLong").score).toBe(4);
    expect(checkPassword("Passw0rd!").score).toBeLessThanOrEqual(4);
  });
});

describe("isNonEmpty", () => {
  it("ignores surrounding whitespace", () => {
    expect(isNonEmpty("   ")).toBe(false);
    expect(isNonEmpty(" a ")).toBe(true);
    expect(isNonEmpty(" ab ", 3)).toBe(false);
  });
});

describe("isValidDateRange", () => {
  const now = new Date("2026-08-04T10:00:00Z");

  it("accepts a future range", () => {
    expect(isValidDateRange("2026-08-05", "2026-08-08", now)).toBe(true);
  });

  it("accepts a range starting today", () => {
    expect(isValidDateRange("2026-08-04", "2026-08-06", now)).toBe(true);
  });

  it("rejects a start in the past", () => {
    expect(isValidDateRange("2026-08-03", "2026-08-06", now)).toBe(false);
  });

  it("rejects an inverted or zero-length range", () => {
    expect(isValidDateRange("2026-08-08", "2026-08-05", now)).toBe(false);
    expect(isValidDateRange("2026-08-05", "2026-08-05", now)).toBe(false);
  });

  it("rejects unparseable dates", () => {
    expect(isValidDateRange("nope", "2026-08-05", now)).toBe(false);
  });
});
