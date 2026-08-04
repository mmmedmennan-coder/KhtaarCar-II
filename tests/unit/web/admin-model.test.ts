import { describe, expect, it } from "vitest";
import {
  actionLabel,
  buildTabs,
  revenueBreakdown,
  validateCommission,
  validateDecision,
  validateSuspension,
} from "../../../src/features/admin/adminModel";
import {
  applyDecisionToList,
  dropFromQueue,
  statusTone,
  type AdminAnalytics,
} from "../../../src/shared/api/admin";

function analytics(queues: Partial<AdminAnalytics["queues"]> = {}): AdminAnalytics {
  return {
    range: {},
    accounts: {
      roles: {},
      statuses: {},
      pendingDocs: 0,
      agencies: 0,
      pendingAgencyDocs: 0,
      pendingCarDocs: 0,
      openReports: 0,
    },
    bookings: {},
    cancellationRate: 0,
    revenue: {
      gmv: 10_000,
      commission: 1200,
      agencyNet: 8800,
      pendingCommission: 400,
      releasedCommission: 800,
      reversedAmount: 500,
      bookingsCounted: 7,
    },
    payoutsByStatus: [],
    topAgencies: [],
    commission: { pct: 12, source: "environment" },
    queues: {
      pendingUserDocs: 0,
      pendingAgencyDocs: 0,
      pendingCarDocs: 0,
      openReports: 0,
      ...queues,
    },
  };
}

describe("buildTabs", () => {
  it("always returns the full tab strip", () => {
    expect(buildTabs(null).map((t) => t.id)).toEqual([
      "overview",
      "users",
      "agencies",
      "vehicles",
      "reports",
      "disputes",
      "payouts",
      "settings",
    ]);
  });

  it("badges only the queues that have work waiting", () => {
    const tabs = buildTabs(analytics({ pendingUserDocs: 3, openReports: 1 }));
    const byId = new Map(tabs.map((t) => [t.id, t]));

    expect(byId.get("users")?.badge).toBe(3);
    expect(byId.get("reports")?.badge).toBe(1);
    // A zero renders no badge at all rather than a grey "0".
    expect(byId.get("agencies")?.badge).toBeUndefined();
    expect(byId.get("overview")?.badge).toBeUndefined();
  });

  it("shows no badges at all before analytics load", () => {
    expect(buildTabs(null).every((t) => t.badge === undefined)).toBe(true);
  });
});

describe("validateDecision", () => {
  it("accepts an approval with no reason", () => {
    expect(validateDecision({ decision: "approve", reason: "" })).toBeNull();
  });

  it("requires a reason for a rejection", () => {
    expect(validateDecision({ decision: "reject", reason: "" })).toContain("motif");
    expect(validateDecision({ decision: "reject", reason: "  ok " })).toContain("motif");
  });

  it("accepts a rejection once it is explained", () => {
    expect(validateDecision({ decision: "reject", reason: "Permis illisible" })).toBeNull();
  });

  it("rejects an over-long reason on either verdict", () => {
    const long = "a".repeat(501);
    expect(validateDecision({ decision: "approve", reason: long })).toContain("500");
    expect(validateDecision({ decision: "reject", reason: long })).toContain("500");
  });
});

describe("validateSuspension", () => {
  it("always requires a reason", () => {
    expect(validateSuspension("")).not.toBeNull();
    expect(validateSuspension("   ")).not.toBeNull();
    expect(validateSuspension("abc")).not.toBeNull();
  });

  it("accepts a real explanation", () => {
    expect(validateSuspension("Fraude avérée sur trois réservations")).toBeNull();
  });

  it("rejects an over-long one", () => {
    expect(validateSuspension("a".repeat(501))).toContain("500");
  });
});

describe("validateCommission", () => {
  it("accepts a rate inside the band", () => {
    expect(validateCommission("12")).toEqual({ error: null, pct: 12 });
    expect(validateCommission("0")).toEqual({ error: null, pct: 0 });
    expect(validateCommission("50")).toEqual({ error: null, pct: 50 });
  });

  it("accepts a comma as the decimal separator", () => {
    // A French-locale keyboard produces "12,5"; refusing it would be a
    // usability bug rather than a validation success.
    expect(validateCommission("12,5").pct).toBe(12.5);
    expect(validateCommission("12,5").error).toBeNull();
  });

  it("refuses a blank or non-numeric value", () => {
    expect(validateCommission("").error).not.toBeNull();
    expect(validateCommission("abc").error).not.toBeNull();
  });

  it("refuses values outside 0–50", () => {
    expect(validateCommission("-1").error).toContain("négative");
    expect(validateCommission("95").error).toContain("50");
  });
});

describe("queue list helpers", () => {
  const items = [{ id: "a", n: 1 }, { id: "b", n: 2 }];

  it("replaces only the row that changed", () => {
    const result = applyDecisionToList(items, { id: "a", n: 9 });
    expect(result[0]).toEqual({ id: "a", n: 9 });
    expect(result[1]).toBe(items[1]);
  });

  it("leaves the list alone when the id is unknown", () => {
    expect(applyDecisionToList(items, { id: "z", n: 9 })).toEqual(items);
  });

  it("preserves order, so a reviewer keeps their place", () => {
    expect(applyDecisionToList(items, { id: "b", n: 5 }).map((i) => i.id)).toEqual(["a", "b"]);
  });

  it("drops a decided row from the queue", () => {
    expect(dropFromQueue(items, "a")).toEqual([{ id: "b", n: 2 }]);
    expect(dropFromQueue(items, "missing")).toEqual(items);
  });

  it("does not mutate the input", () => {
    dropFromQueue(items, "a");
    applyDecisionToList(items, { id: "a", n: 9 });
    expect(items).toHaveLength(2);
    expect(items[0]!.n).toBe(1);
  });
});

describe("statusTone", () => {
  it("maps each status to a consistent tone", () => {
    expect(statusTone("verified")).toBe("success");
    expect(statusTone("resolved")).toBe("success");
    expect(statusTone("pending")).toBe("warning");
    expect(statusTone("reviewing")).toBe("warning");
    expect(statusTone("rejected")).toBe("error");
    expect(statusTone("suspended")).toBe("error");
    expect(statusTone("open")).toBe("info");
    expect(statusTone("unuploaded")).toBe("neutral");
  });
});

describe("actionLabel", () => {
  it("translates a known audit slug", () => {
    expect(actionLabel("user.suspend")).toBe("Compte suspendu");
    expect(actionLabel("settings.commission")).toBe("Commission modifiée");
  });

  it("falls back to the slug rather than losing the information", () => {
    expect(actionLabel("some.new.action")).toBe("some.new.action");
  });
});

describe("revenueBreakdown", () => {
  it("splits banked commission from commission still held", () => {
    const result = revenueBreakdown(analytics());
    expect(result.banked).toBe(800);
    expect(result.held).toBe(400);
    expect(result.reversed).toBe(500);
    expect(result.gmv).toBe(10_000);
  });

  it("returns zeroes before analytics load instead of undefined", () => {
    expect(revenueBreakdown(null)).toEqual({
      gmv: 0,
      banked: 0,
      held: 0,
      reversed: 0,
      agencyNet: 0,
    });
  });
});
