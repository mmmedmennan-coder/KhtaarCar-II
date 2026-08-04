import { describe, expect, it } from "vitest";
import {
  canOfferPickupConfirmation,
  PAYOUT_STATUS_LABELS,
} from "../../../mobile/src/api/payments";
import type { Booking, BookingStatus } from "../../../mobile/src/api/bookings";

const NOW = new Date("2026-08-10T12:00:00Z");
const hoursFromNow = (h: number) => new Date(NOW.getTime() + h * 3_600_000).toISOString();

function booking(status: BookingStatus, startDate: string): Pick<Booking, "status" | "startDate"> {
  return { status, startDate };
}

describe("canOfferPickupConfirmation", () => {
  it("offers confirmation once a confirmed rental has started", () => {
    expect(canOfferPickupConfirmation(booking("approved", hoursFromNow(-1)), NOW)).toBe(true);
    expect(canOfferPickupConfirmation(booking("paid_reserved", hoursFromNow(-1)), NOW)).toBe(true);
  });

  it("offers it at exactly the pickup moment", () => {
    expect(canOfferPickupConfirmation(booking("approved", hoursFromNow(0)), NOW)).toBe(true);
  });

  it("withholds it before the rental starts", () => {
    expect(canOfferPickupConfirmation(booking("approved", hoursFromNow(5)), NOW)).toBe(false);
  });

  it("withholds it on a request the agency has not approved", () => {
    expect(canOfferPickupConfirmation(booking("pending", hoursFromNow(-1)), NOW)).toBe(false);
  });

  it("withholds it once the booking is finished or dead", () => {
    for (const status of [
      "vehicle_picked_up",
      "payout_released",
      "completed",
      "cancelled",
      "rejected",
    ] as const) {
      expect(canOfferPickupConfirmation(booking(status, hoursFromNow(-1)), NOW), status).toBe(false);
    }
  });
});

describe("PAYOUT_STATUS_LABELS", () => {
  it("labels every payout status in French", () => {
    expect(Object.keys(PAYOUT_STATUS_LABELS).sort()).toEqual([
      "failed",
      "pending",
      "released",
      "reversed",
    ]);
    for (const label of Object.values(PAYOUT_STATUS_LABELS)) {
      expect(label.length).toBeGreaterThan(0);
    }
  });
});
