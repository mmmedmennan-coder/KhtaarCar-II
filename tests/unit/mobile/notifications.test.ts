import { describe, expect, it } from "vitest";
import {
  NOTIFICATION_TYPE_LABELS,
  applyRead,
  applyReadAll,
  badgeLabel,
  type AppNotification,
} from "../../../mobile/src/api/notifications";

function note(id: string, read = false): AppNotification {
  return {
    id,
    title: `Titre ${id}`,
    message: "Message",
    type: "booking",
    read,
    channels: ["in_app"],
    createdAt: "2026-08-10T12:00:00Z",
  };
}

describe("applyRead", () => {
  it("marks one as read and decrements the badge", () => {
    const result = applyRead([note("a"), note("b")], 2, "a");

    expect(result.items.find((n) => n.id === "a")!.read).toBe(true);
    expect(result.items.find((n) => n.id === "b")!.read).toBe(false);
    expect(result.unread).toBe(1);
  });

  it("changes nothing when the item is already read", () => {
    const result = applyRead([note("a", true)], 0, "a");
    expect(result.unread).toBe(0);
  });

  it("does not decrement below zero if the count is already stale", () => {
    const result = applyRead([note("a")], 0, "a");
    expect(result.unread).toBe(0);
  });

  it("ignores an id that isn't in the list", () => {
    const result = applyRead([note("a")], 1, "missing");
    expect(result.unread).toBe(1);
    expect(result.items).toHaveLength(1);
  });

  it("does not mutate the input list", () => {
    const items = [note("a")];
    applyRead(items, 1, "a");
    expect(items[0]!.read).toBe(false);
  });
});

describe("applyReadAll", () => {
  it("marks everything read and zeroes the badge", () => {
    const result = applyReadAll([note("a"), note("b", true), note("c")]);

    expect(result.items.every((n) => n.read)).toBe(true);
    expect(result.unread).toBe(0);
  });

  it("handles an empty list", () => {
    expect(applyReadAll([])).toEqual({ items: [], unread: 0 });
  });

  it("does not mutate the input list", () => {
    const items = [note("a")];
    applyReadAll(items);
    expect(items[0]!.read).toBe(false);
  });
});

describe("badgeLabel", () => {
  it("is empty when there is nothing unread", () => {
    expect(badgeLabel(0)).toBe("");
    expect(badgeLabel(-1)).toBe("");
  });

  it("shows the exact count up to the cap", () => {
    expect(badgeLabel(1)).toBe("1");
    expect(badgeLabel(9)).toBe("9");
  });

  it("caps beyond the maximum rather than overflowing the badge", () => {
    expect(badgeLabel(10)).toBe("9+");
    expect(badgeLabel(500)).toBe("9+");
  });

  it("respects a custom cap", () => {
    expect(badgeLabel(150, 99)).toBe("99+");
  });
});

describe("NOTIFICATION_TYPE_LABELS", () => {
  it("labels every type in French", () => {
    expect(Object.keys(NOTIFICATION_TYPE_LABELS).sort()).toEqual([
      "account",
      "booking",
      "document",
      "message",
      "negotiation",
      "payment",
      "review",
      "system",
    ]);
  });
});
