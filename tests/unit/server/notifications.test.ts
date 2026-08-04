import { describe, expect, it } from "vitest";
import {
  defaultsFor,
  resolveChannels,
} from "../../../server/src/services/notification.service";
import type { NotificationType } from "@prisma/client";

const ALL_TYPES: NotificationType[] = [
  "booking",
  "payment",
  "negotiation",
  "message",
  "review",
  "document",
  "account",
  "system",
];

describe("defaultsFor", () => {
  it("covers every notification type", () => {
    for (const type of ALL_TYPES) {
      expect(defaultsFor(type), type).toBeDefined();
    }
  });

  it("keeps in-app on for every type — it is the record of what happened", () => {
    for (const type of ALL_TYPES) {
      expect(defaultsFor(type).inApp, type).toBe(true);
    }
  });

  it("reaches further for money and account security than for chatter", () => {
    // Missing a payout or a suspension has real consequences; missing a
    // negotiation counter-offer does not.
    expect(defaultsFor("payment").sms).toBe(true);
    expect(defaultsFor("account").sms).toBe(true);
    expect(defaultsFor("message").sms).toBe(false);
    expect(defaultsFor("review").email).toBe(false);
  });

  it("does not e-mail on every chat message", () => {
    expect(defaultsFor("message").email).toBe(false);
    expect(defaultsFor("negotiation").email).toBe(false);
  });
});

describe("resolveChannels", () => {
  it("falls back to the platform default when the user has no preference", () => {
    expect(resolveChannels("payment", null)).toEqual(["in_app", "email", "sms", "push"]);
    expect(resolveChannels("review", null)).toEqual(["in_app"]);
  });

  it("honours an explicit preference over the default", () => {
    expect(
      resolveChannels("payment", { inApp: true, email: false, sms: false, push: false })
    ).toEqual(["in_app"]);

    expect(resolveChannels("review", { inApp: true, email: true, sms: true, push: true })).toEqual([
      "in_app",
      "email",
      "sms",
      "push",
    ]);
  });

  it("always keeps in-app, even when the user switched it off", () => {
    // A user who muted everything still needs to be able to find out why
    // their booking was refused when they next open the app.
    const channels = resolveChannels("booking", {
      inApp: false,
      email: false,
      sms: false,
      push: false,
    });
    expect(channels).toEqual(["in_app"]);
  });

  it("orders channels predictably", () => {
    const channels = resolveChannels("account", {
      inApp: true,
      email: true,
      sms: true,
      push: true,
    });
    expect(channels).toEqual(["in_app", "email", "sms", "push"]);
  });

  it("never returns duplicates", () => {
    for (const type of ALL_TYPES) {
      const channels = resolveChannels(type, null);
      expect(new Set(channels).size, type).toBe(channels.length);
    }
  });
});
