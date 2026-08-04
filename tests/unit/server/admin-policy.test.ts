import { describe, expect, it } from "vitest";
import {
  canChangeCommission,
  canCreateStaff,
  canDeleteAccount,
  canDeleteCar,
  canModerate,
  canReinstate,
  canResolveReport,
  canReviewDocuments,
  canSuspend,
  isStaff,
  normaliseCommission,
  resolveDocumentDecision,
  statusAfterReinstate,
} from "../../../server/src/services/admin-policy";

const admin = { id: "admin-1", role: "admin" } as const;
const superadmin = { id: "super-1", role: "superadmin" } as const;
const renter = { id: "renter-1", role: "renter" } as const;

describe("isStaff", () => {
  it("covers only the two back-office roles", () => {
    expect(isStaff("admin")).toBe(true);
    expect(isStaff("superadmin")).toBe(true);
    expect(isStaff("renter")).toBe(false);
    expect(isStaff("agency")).toBe(false);
  });
});

describe("canModerate", () => {
  it("lets an admin act on a renter", () => {
    expect(canModerate(admin, renter).allowed).toBe(true);
  });

  it("refuses a non-staff actor outright", () => {
    expect(canModerate(renter, { id: "other", role: "renter" }).allowed).toBe(false);
  });

  it("refuses acting on yourself", () => {
    // Self-suspension and self-deletion are either a mistake or an attempt
    // to erase a trail; neither is something to allow silently.
    const result = canModerate(admin, { id: admin.id, role: "admin" });
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("propre compte");
  });

  it("refuses acting on a superadmin, even as a superadmin", () => {
    expect(canModerate(admin, { id: "s", role: "superadmin" }).allowed).toBe(false);
    expect(canModerate(superadmin, { id: "s2", role: "superadmin" }).allowed).toBe(false);
  });

  it("only lets a superadmin act on an admin", () => {
    expect(canModerate(admin, { id: "a2", role: "admin" }).allowed).toBe(false);
    expect(canModerate(superadmin, { id: "a2", role: "admin" }).allowed).toBe(true);
  });
});

describe("privileged actions", () => {
  it("restricts staff creation to a superadmin", () => {
    expect(canCreateStaff(admin).allowed).toBe(false);
    expect(canCreateStaff(superadmin).allowed).toBe(true);
  });

  it("restricts commission changes to a superadmin", () => {
    expect(canChangeCommission(admin).allowed).toBe(false);
    expect(canChangeCommission(superadmin).allowed).toBe(true);
  });
});

describe("resolveDocumentDecision", () => {
  it("approval verifies the account and clears any reason", () => {
    const outcome = resolveDocumentDecision("approve");
    expect(outcome).toEqual({
      docStatus: "verified",
      accountStatus: "verified",
      verified: true,
      rejectionReason: null,
    });
  });

  it("rejection carries the reason through to the user", () => {
    const outcome = resolveDocumentDecision("reject", "  Permis illisible.  ");
    expect(outcome.docStatus).toBe("rejected");
    expect(outcome.accountStatus).toBe("rejected");
    expect(outcome.verified).toBe(false);
    expect(outcome.rejectionReason).toBe("Permis illisible.");
  });

  it("falls back to a generic reason rather than storing an empty one", () => {
    expect(resolveDocumentDecision("reject", "   ").rejectionReason).toBe(
      "Documents non conformes."
    );
    expect(resolveDocumentDecision("reject").rejectionReason).toBe("Documents non conformes.");
  });
});

describe("canReviewDocuments", () => {
  it("refuses ruling on documents nobody uploaded", () => {
    expect(canReviewDocuments("unuploaded", "approve").allowed).toBe(false);
    expect(canReviewDocuments("unuploaded", "reject").allowed).toBe(false);
  });

  it("refuses a decision that changes nothing", () => {
    expect(canReviewDocuments("verified", "approve").allowed).toBe(false);
    expect(canReviewDocuments("rejected", "reject").allowed).toBe(false);
  });

  it("allows reversing a previous decision", () => {
    expect(canReviewDocuments("verified", "reject").allowed).toBe(true);
    expect(canReviewDocuments("rejected", "approve").allowed).toBe(true);
  });

  it("allows either verdict on a pending submission", () => {
    expect(canReviewDocuments("pending", "approve").allowed).toBe(true);
    expect(canReviewDocuments("pending", "reject").allowed).toBe(true);
  });
});

describe("suspension", () => {
  it("refuses suspending something already suspended", () => {
    expect(canSuspend("suspended").allowed).toBe(false);
    expect(canSuspend("verified").allowed).toBe(true);
    expect(canSuspend("pending").allowed).toBe(true);
  });

  it("refuses reinstating something that is not suspended", () => {
    expect(canReinstate("verified").allowed).toBe(false);
    expect(canReinstate("suspended").allowed).toBe(true);
  });

  it("never hands back privileges the documents did not earn", () => {
    // Lifting a suspension restores the account, not a verification it
    // never had.
    expect(statusAfterReinstate("verified")).toBe("verified");
    expect(statusAfterReinstate("rejected")).toBe("rejected");
    expect(statusAfterReinstate("pending")).toBe("pending");
    expect(statusAfterReinstate("unuploaded")).toBe("pending");
  });
});

describe("canResolveReport", () => {
  it("allows working an open or in-progress report", () => {
    expect(canResolveReport("open").allowed).toBe(true);
    expect(canResolveReport("reviewing").allowed).toBe(true);
  });

  it("refuses reopening a closed one", () => {
    expect(canResolveReport("resolved").allowed).toBe(false);
    expect(canResolveReport("dismissed").allowed).toBe(false);
  });
});

describe("deletion guards", () => {
  it("allows deleting an account with no history", () => {
    expect(canDeleteAccount({ bookings: 0, reviews: 0 }).allowed).toBe(true);
  });

  it("refuses deleting an account with rentals or reviews", () => {
    expect(canDeleteAccount({ bookings: 1, reviews: 0 }).allowed).toBe(false);
    expect(canDeleteAccount({ bookings: 0, reviews: 1 }).allowed).toBe(false);
    expect(canDeleteAccount({ bookings: 3, reviews: 2 }).reason).toContain("Suspendez");
  });

  it("refuses deleting a vehicle that has been rented", () => {
    expect(canDeleteCar({ bookings: 0 }).allowed).toBe(true);
    expect(canDeleteCar({ bookings: 1 }).allowed).toBe(false);
  });
});

describe("normaliseCommission", () => {
  it("keeps a sane rate untouched", () => {
    expect(normaliseCommission(12)).toBe(12);
    expect(normaliseCommission(12.5)).toBe(12.5);
  });

  it("clamps to the 0–50 band", () => {
    expect(normaliseCommission(-5)).toBe(0);
    expect(normaliseCommission(95)).toBe(50);
  });

  it("rounds to two decimals", () => {
    expect(normaliseCommission(12.4999999998)).toBe(12.5);
    expect(normaliseCommission(9.999)).toBe(10);
  });

  it("refuses a value that is not a number", () => {
    expect(() => normaliseCommission(Number.NaN)).toThrow(RangeError);
    expect(() => normaliseCommission(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});
