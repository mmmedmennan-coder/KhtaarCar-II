import { describe, expect, it } from "vitest";
import {
  dropDecided,
  totalPending,
  validateReason,
  type AdminQueues,
} from "../../../mobile/src/api/admin";

const queues: AdminQueues = {
  pendingUserDocs: 2,
  pendingAgencyDocs: 1,
  pendingCarDocs: 4,
  openReports: 3,
};

describe("totalPending", () => {
  it("sums every queue", () => {
    expect(totalPending(queues)).toBe(10);
  });

  it("returns 0 before analytics have loaded", () => {
    expect(totalPending(undefined)).toBe(0);
  });

  it("returns 0 when every queue is empty", () => {
    expect(
      totalPending({
        pendingUserDocs: 0,
        pendingAgencyDocs: 0,
        pendingCarDocs: 0,
        openReports: 0,
      })
    ).toBe(0);
  });
});

describe("dropDecided", () => {
  const items = [{ id: "a" }, { id: "b" }, { id: "c" }];

  it("removes the decided item", () => {
    expect(dropDecided(items, "b").map((i) => i.id)).toEqual(["a", "c"]);
  });

  it("is a no-op for an unknown id", () => {
    expect(dropDecided(items, "z")).toEqual(items);
  });

  it("does not mutate the input", () => {
    dropDecided(items, "a");
    expect(items).toHaveLength(3);
  });

  it("preserves order", () => {
    expect(dropDecided(items, "a").map((i) => i.id)).toEqual(["b", "c"]);
  });
});

describe("validateReason", () => {
  it("needs nothing to approve", () => {
    expect(validateReason("approve", "")).toBeNull();
    expect(validateReason("approve", "note interne")).toBeNull();
  });

  it("requires an explanation to reject or suspend", () => {
    expect(validateReason("reject", "")).not.toBeNull();
    expect(validateReason("reject", "  no ")).not.toBeNull();
    expect(validateReason("suspend", "abcd")).not.toBeNull();
  });

  it("accepts a real explanation", () => {
    expect(validateReason("reject", "Photo du permis illisible")).toBeNull();
    expect(validateReason("suspend", "Comportement frauduleux")).toBeNull();
  });

  it("caps the length at the server's bound", () => {
    expect(validateReason("reject", "a".repeat(501))).toContain("500");
    expect(validateReason("reject", "a".repeat(500))).toBeNull();
  });
});
