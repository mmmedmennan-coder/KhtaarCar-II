import { describe, expect, it } from "vitest";
import {
  AUTO_RELEASE_HOURS,
  autoReleaseTime,
  canConfirmPickup,
  canRelease,
  canReverse,
  isHeld,
  splitCommission,
  statusAfterRelease,
} from "../../../server/src/services/escrow.service";

const NOW = new Date("2026-08-10T12:00:00Z");
const hoursFromNow = (h: number) => new Date(NOW.getTime() + h * 3_600_000);

describe("splitCommission", () => {
  it("splits gross into commission and net", () => {
    expect(splitCommission(1000, 12)).toEqual({
      grossAmount: 1000,
      commissionPct: 12,
      commissionAmount: 120,
      netAmount: 880,
    });
  });

  it("always reconciles: commission + net equals gross exactly", () => {
    for (const gross of [1, 7, 99, 333, 1001, 78_431]) {
      for (const pct of [0, 3, 7.5, 12, 33.3, 50, 100]) {
        const split = splitCommission(gross, pct);
        expect(split.commissionAmount + split.netAmount, `${gross}@${pct}`).toBe(split.grossAmount);
      }
    }
  });

  it("takes nothing at 0 % and everything at 100 %", () => {
    expect(splitCommission(1000, 0)).toMatchObject({ commissionAmount: 0, netAmount: 1000 });
    expect(splitCommission(1000, 100)).toMatchObject({ commissionAmount: 1000, netAmount: 0 });
  });

  it("clamps a nonsensical rate rather than producing negative money", () => {
    expect(splitCommission(1000, -5).commissionAmount).toBe(0);
    expect(splitCommission(1000, 500).netAmount).toBe(0);
  });

  it("never returns fractional dirhams", () => {
    const split = splitCommission(333, 7.5);
    expect(Number.isInteger(split.commissionAmount)).toBe(true);
    expect(Number.isInteger(split.netAmount)).toBe(true);
  });

  it("handles a zero-amount booking without dividing by anything", () => {
    expect(splitCommission(0, 12)).toMatchObject({ commissionAmount: 0, netAmount: 0 });
  });
});

describe("autoReleaseTime", () => {
  it("is 24 hours after the scheduled pickup, not after booking", () => {
    const pickup = new Date("2026-09-01T09:00:00Z");
    expect(autoReleaseTime(pickup).toISOString()).toBe("2026-09-02T09:00:00.000Z");
    expect(AUTO_RELEASE_HOURS).toBe(24);
  });
});

describe("isHeld", () => {
  it("is true only for funds actually in escrow", () => {
    expect(isHeld("held_escrow")).toBe(true);
    for (const status of ["unpaid", "paid", "payout_released", "refunded"] as const) {
      expect(isHeld(status), status).toBe(false);
    }
  });
});

describe("canRelease", () => {
  const base = {
    status: "approved" as const,
    paymentStatus: "held_escrow" as const,
    startDate: hoursFromNow(-48),
    pickupConfirmedAt: null,
    now: NOW,
  };

  it("releases once the 24 h timer has expired", () => {
    const result = canRelease(base);
    expect(result.eligible).toBe(true);
    expect(result.viaPickupConfirmation).toBe(false);
  });

  it("releases immediately when the renter confirmed pickup", () => {
    const result = canRelease({
      ...base,
      startDate: hoursFromNow(-1),
      pickupConfirmedAt: hoursFromNow(-0.5),
    });
    expect(result.eligible).toBe(true);
    expect(result.viaPickupConfirmation).toBe(true);
  });

  it("refuses before the timer expires and without confirmation", () => {
    const result = canRelease({ ...base, startDate: hoursFromNow(-2) });
    expect(result.eligible).toBe(false);
    expect(result.reason).toContain("24 h");
  });

  it("refuses at exactly one second before the deadline and allows it at the deadline", () => {
    const justBefore = canRelease({
      ...base,
      startDate: new Date(NOW.getTime() - 24 * 3_600_000 + 1000),
    });
    const exactly = canRelease({ ...base, startDate: new Date(NOW.getTime() - 24 * 3_600_000) });

    expect(justBefore.eligible).toBe(false);
    expect(exactly.eligible).toBe(true);
  });

  it("refuses when nothing is held", () => {
    expect(canRelease({ ...base, paymentStatus: "unpaid" }).reason).toMatch(/séquestré/i);
  });

  it("refuses to pay twice", () => {
    expect(canRelease({ ...base, paymentStatus: "payout_released" }).reason).toMatch(/déjà/i);
  });

  it("refuses after a refund", () => {
    expect(canRelease({ ...base, paymentStatus: "refunded" }).reason).toMatch(/remboursée/i);
  });

  it("refuses on a cancelled or rejected booking, even past the timer", () => {
    expect(canRelease({ ...base, status: "cancelled" }).eligible).toBe(false);
    expect(canRelease({ ...base, status: "rejected" }).eligible).toBe(false);
  });

  it("still refuses a confirmed pickup whose money was already refunded", () => {
    const result = canRelease({
      ...base,
      paymentStatus: "refunded",
      pickupConfirmedAt: hoursFromNow(-1),
    });
    expect(result.eligible).toBe(false);
  });
});

describe("canConfirmPickup", () => {
  const base = {
    status: "approved" as const,
    startDate: hoursFromNow(-1),
    pickupConfirmedAt: null,
    now: NOW,
  };

  it("allows confirmation once the rental has started", () => {
    expect(canConfirmPickup(base).allowed).toBe(true);
  });

  it("refuses before the rental starts", () => {
    const result = canConfirmPickup({ ...base, startDate: hoursFromNow(5) });
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/n'a pas encore commencé/i);
  });

  it("refuses a second confirmation", () => {
    const result = canConfirmPickup({ ...base, pickupConfirmedAt: hoursFromNow(-0.5) });
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/déjà/i);
  });

  it("refuses on a booking the agency has not yet approved", () => {
    expect(canConfirmPickup({ ...base, status: "pending" }).reason).toMatch(/validée/i);
  });

  it("refuses on a cancelled booking", () => {
    expect(canConfirmPickup({ ...base, status: "cancelled" }).allowed).toBe(false);
  });
});

describe("statusAfterRelease", () => {
  it("moves both the booking and the payment to released", () => {
    expect(statusAfterRelease()).toEqual({
      status: "payout_released",
      paymentStatus: "payout_released",
    });
  });
});

describe("canReverse", () => {
  it("only reverses a payout that actually went out", () => {
    expect(canReverse("released").allowed).toBe(true);
    for (const status of ["pending", "failed", "reversed"] as const) {
      expect(canReverse(status).allowed, status).toBe(false);
    }
  });
});
