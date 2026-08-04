import { describe, expect, it } from "vitest";
import {
  generateOpaqueToken,
  generateVerificationCode,
  hashToken,
  parseDuration,
  safeCompare,
} from "../../../server/src/lib/tokens";
import { capabilitiesFor } from "../../../server/src/services/identity.service";

describe("generateOpaqueToken", () => {
  it("produces a URL-safe, high-entropy string", () => {
    const token = generateOpaqueToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(token.length).toBeGreaterThanOrEqual(43); // 32 bytes in base64url
  });

  it("never repeats across a large sample", () => {
    const seen = new Set(Array.from({ length: 2000 }, () => generateOpaqueToken()));
    expect(seen.size).toBe(2000);
  });
});

describe("hashToken", () => {
  it("is deterministic and irreversible-looking", () => {
    const hash = hashToken("secret-token");
    expect(hash).toBe(hashToken("secret-token"));
    expect(hash).toHaveLength(64);
    expect(hash).not.toContain("secret-token");
  });

  it("gives different hashes for different inputs", () => {
    expect(hashToken("a")).not.toBe(hashToken("b"));
  });
});

describe("safeCompare", () => {
  it("matches identical strings", () => {
    expect(safeCompare("abc123", "abc123")).toBe(true);
  });

  it("rejects different strings, including different lengths", () => {
    expect(safeCompare("abc123", "abc124")).toBe(false);
    expect(safeCompare("abc", "abcd")).toBe(false);
    expect(safeCompare("", "a")).toBe(false);
  });
});

describe("generateVerificationCode", () => {
  it("is always six digits, zero-padded", () => {
    for (let i = 0; i < 500; i++) {
      expect(generateVerificationCode()).toMatch(/^\d{6}$/);
    }
  });

  it("spans the full range rather than clustering", () => {
    const codes = Array.from({ length: 500 }, () => Number(generateVerificationCode()));
    expect(Math.min(...codes)).toBeLessThan(200_000);
    expect(Math.max(...codes)).toBeGreaterThan(800_000);
  });
});

describe("parseDuration", () => {
  it("understands every supported unit", () => {
    expect(parseDuration("500ms")).toBe(500);
    expect(parseDuration("45s")).toBe(45_000);
    expect(parseDuration("15m")).toBe(900_000);
    expect(parseDuration("2h")).toBe(7_200_000);
    expect(parseDuration("30d")).toBe(2_592_000_000);
  });

  it("tolerates surrounding whitespace", () => {
    expect(parseDuration("  15m ")).toBe(900_000);
  });

  it("throws on anything it cannot parse, rather than silently returning NaN", () => {
    for (const bad of ["", "15", "15y", "m15", "abc"]) {
      expect(() => parseDuration(bad), bad).toThrow(/Invalid duration/);
    }
  });
});

describe("capabilitiesFor", () => {
  const verifiedRenter = {
    role: "renter",
    status: "verified",
    docStatus: "verified",
    emailVerifiedAt: new Date(),
    phoneVerifiedAt: null,
  };

  it("lets a fully verified renter book", () => {
    const caps = capabilitiesFor(verifiedRenter);
    expect(caps).toMatchObject({ canBrowse: true, canNegotiate: true, canBook: true, canListCars: false });
    expect(caps.blockedReason).toBeUndefined();
  });

  it("blocks everything but browsing for a suspended account", () => {
    const caps = capabilitiesFor({ ...verifiedRenter, status: "suspended" });
    expect(caps).toMatchObject({ canBrowse: true, canNegotiate: false, canBook: false, canListCars: false });
    expect(caps.blockedReason).toMatch(/suspendu/i);
  });

  it("blocks booking and negotiating until a contact channel is confirmed", () => {
    const caps = capabilitiesFor({
      ...verifiedRenter,
      emailVerifiedAt: null,
      phoneVerifiedAt: null,
    });
    expect(caps.canNegotiate).toBe(false);
    expect(caps.canBook).toBe(false);
    expect(caps.blockedReason).toMatch(/e-mail|téléphone/i);
  });

  it("accepts a confirmed phone alone as sufficient contact verification", () => {
    const caps = capabilitiesFor({
      ...verifiedRenter,
      emailVerifiedAt: null,
      phoneVerifiedAt: new Date(),
    });
    expect(caps.canBook).toBe(true);
  });

  it("lets an unverified renter negotiate but not book", () => {
    const caps = capabilitiesFor({ ...verifiedRenter, docStatus: "pending" });
    expect(caps.canNegotiate).toBe(true);
    expect(caps.canBook).toBe(false);
    expect(caps.blockedReason).toMatch(/documents/i);
  });

  it("gates car listing on approved company documents", () => {
    const pending = capabilitiesFor({ ...verifiedRenter, role: "agency", docStatus: "pending" });
    expect(pending.canListCars).toBe(false);
    expect(pending.blockedReason).toMatch(/entreprise/i);

    const approved = capabilitiesFor({ ...verifiedRenter, role: "agency", docStatus: "verified" });
    expect(approved.canListCars).toBe(true);
    expect(approved.blockedReason).toBeUndefined();
  });

  it("never lets an agency account book a car for itself", () => {
    expect(capabilitiesFor({ ...verifiedRenter, role: "agency", docStatus: "verified" }).canBook).toBe(
      false
    );
  });

  it("grants admins everything once their contact is confirmed", () => {
    const caps = capabilitiesFor({ ...verifiedRenter, role: "admin", docStatus: "unuploaded" });
    expect(caps).toMatchObject({ canBrowse: true, canNegotiate: true, canBook: true, canListCars: true });
  });
});
