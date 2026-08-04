import { describe, expect, it } from "vitest";
import {
  computeRefund,
  FREE_CANCELLATION_HOURS,
  isCancellable,
  paymentStatusAfterCancellation,
} from "../../../server/src/services/cancellation.service";

const NOW = new Date("2026-08-04T12:00:00Z");
const policy = { refundPct: 50, cutoffHours: 24 };

/** A pickup date `hours` from NOW. */
function pickupIn(hours: number): Date {
  return new Date(NOW.getTime() + hours * 3_600_000);
}

describe("isCancellable", () => {
  it("allows cancelling before the car has moved", () => {
    for (const status of ["pending", "paid_reserved", "approved"] as const) {
      expect(isCancellable(status), status).toBe(true);
    }
  });

  it("refuses once the vehicle is picked up or the booking is settled", () => {
    for (const status of [
      "vehicle_picked_up",
      "payout_released",
      "completed",
      "cancelled",
      "rejected",
    ] as const) {
      expect(isCancellable(status), status).toBe(false);
    }
  });
});

describe("computeRefund", () => {
  it("refunds everything more than 7 days out", () => {
    const decision = computeRefund({
      amountPaid: 1440,
      startDate: pickupIn(FREE_CANCELLATION_HOURS + 1),
      now: NOW,
      policy,
      paymentStatus: "held_escrow",
    });

    expect(decision.tier).toBe("full");
    expect(decision.refundAmount).toBe(1440);
    expect(decision.explanation).toMatch(/gratuite/i);
  });

  it("treats exactly 7 days out as still free", () => {
    const decision = computeRefund({
      amountPaid: 1000,
      startDate: pickupIn(FREE_CANCELLATION_HOURS),
      now: NOW,
      policy,
      paymentStatus: "held_escrow",
    });

    expect(decision.tier).toBe("full");
  });

  it("applies the agency's percentage between 7 days and the cutoff", () => {
    const decision = computeRefund({
      amountPaid: 1000,
      startDate: pickupIn(48),
      now: NOW,
      policy,
      paymentStatus: "held_escrow",
    });

    expect(decision.tier).toBe("partial");
    expect(decision.refundAmount).toBe(500);
    expect(decision.explanation).toContain("50 %");
  });

  it("refunds nothing inside the cutoff window", () => {
    const decision = computeRefund({
      amountPaid: 1000,
      startDate: pickupIn(12),
      now: NOW,
      policy,
      paymentStatus: "held_escrow",
    });

    expect(decision.tier).toBe("none");
    expect(decision.refundAmount).toBe(0);
    expect(decision.explanation).toMatch(/non remboursable/i);
  });

  it("treats exactly the cutoff hour as still partially refundable", () => {
    const decision = computeRefund({
      amountPaid: 1000,
      startDate: pickupIn(24),
      now: NOW,
      policy,
      paymentStatus: "held_escrow",
    });

    expect(decision.tier).toBe("partial");
  });

  it("refunds nothing after the pickup time has passed", () => {
    const decision = computeRefund({
      amountPaid: 1000,
      startDate: pickupIn(-5),
      now: NOW,
      policy,
      paymentStatus: "held_escrow",
    });

    expect(decision.refundAmount).toBe(0);
  });

  it("honours a 0 % policy as genuinely non-refundable", () => {
    const decision = computeRefund({
      amountPaid: 1000,
      startDate: pickupIn(48),
      now: NOW,
      policy: { refundPct: 0, cutoffHours: 24 },
      paymentStatus: "held_escrow",
    });

    expect(decision.tier).toBe("none");
    expect(decision.refundAmount).toBe(0);
  });

  it("honours a 100 % policy", () => {
    const decision = computeRefund({
      amountPaid: 1000,
      startDate: pickupIn(48),
      now: NOW,
      policy: { refundPct: 100, cutoffHours: 24 },
      paymentStatus: "held_escrow",
    });

    expect(decision.refundAmount).toBe(1000);
  });

  it("has nothing to refund when nothing was paid", () => {
    const decision = computeRefund({
      amountPaid: 1440,
      startDate: pickupIn(2),
      now: NOW,
      policy,
      paymentStatus: "unpaid",
    });

    expect(decision.refundAmount).toBe(0);
    expect(decision.explanation).toMatch(/Aucun paiement/i);
  });

  it("does not refund twice", () => {
    const decision = computeRefund({
      amountPaid: 1000,
      startDate: pickupIn(200),
      now: NOW,
      policy,
      paymentStatus: "refunded",
    });

    expect(decision.tier).toBe("none");
    expect(decision.refundAmount).toBe(0);
    expect(decision.explanation).toMatch(/déjà/i);
  });

  it("rounds to whole dirhams", () => {
    const decision = computeRefund({
      amountPaid: 999,
      startDate: pickupIn(48),
      now: NOW,
      policy: { refundPct: 33, cutoffHours: 24 },
      paymentStatus: "held_escrow",
    });

    expect(Number.isInteger(decision.refundAmount)).toBe(true);
    expect(decision.refundAmount).toBe(330);
  });

  it("never refunds more than was paid", () => {
    for (const hours of [200, 100, 48, 25, 12, 1]) {
      const decision = computeRefund({
        amountPaid: 1000,
        startDate: pickupIn(hours),
        now: NOW,
        policy: { refundPct: 100, cutoffHours: 24 },
        paymentStatus: "held_escrow",
      });
      expect(decision.refundAmount, `${hours}h`).toBeLessThanOrEqual(1000);
    }
  });
});

describe("paymentStatusAfterCancellation", () => {
  it("leaves an unpaid booking unpaid", () => {
    expect(paymentStatusAfterCancellation("unpaid", 0)).toBe("unpaid");
  });

  it("marks a refunded booking as refunded", () => {
    expect(paymentStatusAfterCancellation("held_escrow", 500)).toBe("refunded");
  });

  it("keeps the money held when nothing is refunded", () => {
    expect(paymentStatusAfterCancellation("held_escrow", 0)).toBe("held_escrow");
  });
});
