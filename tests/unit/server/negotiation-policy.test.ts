import { describe, expect, it } from "vitest";
import {
  decideNegotiation,
  isExpired,
  MAX_ROUNDS,
  negotiationExpiry,
  NEGOTIATION_TTL_DAYS,
  validateOffer,
} from "../../../server/src/services/negotiation-policy";

const car = { basePrice: 500, minPrice: 350 };

function decide(offeredPrice: number, roundCount = 1) {
  return decideNegotiation({ ...car, offeredPrice, roundCount });
}

describe("decideNegotiation", () => {
  it("is deterministic — the same offer always gets the same answer", () => {
    // The previous implementation used Math.random(), so identical inputs
    // could accept or counter. Run it enough times to catch a regression.
    const results = Array.from({ length: 50 }, () => decide(400));
    expect(new Set(results.map((r) => `${r.decision}:${r.counterPrice}`)).size).toBe(1);
  });

  it("accepts anything within 10 % of the list price", () => {
    expect(decide(500).decision).toBe("accept");
    expect(decide(450).decision).toBe("accept");
    expect(decide(449).decision).not.toBe("accept");
  });

  it("counters an offer that clears the floor but not the target", () => {
    const result = decide(400);
    expect(result.decision).toBe("counter");
    expect(result.rationale).toBe("meets_floor");
    // Meets in the middle between the offer and the list price.
    expect(result.counterPrice).toBe(450);
  });

  it("counters just above the floor when the offer is below it but plausible", () => {
    const result = decide(320);
    expect(result.decision).toBe("counter");
    expect(result.rationale).toBe("below_floor");
    expect(result.counterPrice).toBeGreaterThanOrEqual(car.minPrice);
  });

  it("never counters at or below its own floor", () => {
    for (let offer = 250; offer < car.minPrice; offer += 5) {
      const result = decide(offer);
      if (result.decision === "counter") {
        expect(result.counterPrice, `offer ${offer}`).toBeGreaterThanOrEqual(car.minPrice);
      }
    }
  });

  it("declines an offer far below the floor", () => {
    const result = decide(200);
    expect(result.decision).toBe("decline");
    expect(result.rationale).toBe("insulting");
  });

  it("draws the insult line at 85 % of the floor", () => {
    expect(decide(Math.ceil(car.minPrice * 0.85)).decision).toBe("counter");
    expect(decide(Math.floor(car.minPrice * 0.85) - 1).decision).toBe("decline");
  });

  it("stops haggling on the final round and takes an acceptable offer", () => {
    const midRound = decide(400, 2);
    const finalRound = decide(400, MAX_ROUNDS);

    expect(midRound.decision).toBe("counter");
    expect(finalRound.decision).toBe("accept");
    expect(finalRound.rationale).toBe("final_round");
  });

  it("declines on the final round when the offer is under the floor", () => {
    const result = decide(320, MAX_ROUNDS);
    expect(result.decision).toBe("decline");
    expect(result.rationale).toBe("final_round");
  });

  it("never counters above the list price", () => {
    for (let offer = 1; offer <= car.basePrice; offer += 7) {
      const result = decide(offer);
      expect(result.counterPrice, `offer ${offer}`).toBeLessThanOrEqual(car.basePrice);
    }
  });

  it("always returns whole dirhams", () => {
    for (const offer of [333, 371, 419, 487]) {
      expect(Number.isInteger(decide(offer).counterPrice)).toBe(true);
    }
  });

  it("converges: each counter is closer to the list price than the last offer", () => {
    let offer = 300;
    for (let round = 1; round < MAX_ROUNDS; round++) {
      const result = decideNegotiation({ ...car, offeredPrice: offer, roundCount: round });
      if (result.decision !== "counter") break;
      expect(result.counterPrice).toBeGreaterThan(offer);
      offer = result.counterPrice;
    }
  });
});

describe("validateOffer", () => {
  it("accepts a plausible offer", () => {
    expect(validateOffer({ offeredPrice: 400, basePrice: 500 }).valid).toBe(true);
  });

  it("rejects a non-positive or non-finite offer", () => {
    expect(validateOffer({ offeredPrice: 0, basePrice: 500 }).valid).toBe(false);
    expect(validateOffer({ offeredPrice: -10, basePrice: 500 }).valid).toBe(false);
    expect(validateOffer({ offeredPrice: Number.NaN, basePrice: 500 }).valid).toBe(false);
  });

  it("rejects an offer above the list price", () => {
    expect(validateOffer({ offeredPrice: 600, basePrice: 500 }).valid).toBe(false);
  });

  it("accepts an offer exactly at the list price", () => {
    expect(validateOffer({ offeredPrice: 500, basePrice: 500 }).valid).toBe(true);
  });

  it("never mentions the floor — that would leak the bargaining position", () => {
    const result = validateOffer({ offeredPrice: 1, basePrice: 500 });
    expect(result.reason ?? "").not.toMatch(/plancher|minimum|350/);
  });
});

describe("expiry", () => {
  it("expires a week out", () => {
    const from = new Date("2026-08-10T12:00:00Z");
    const expiry = negotiationExpiry(from);
    expect(expiry.getTime() - from.getTime()).toBe(NEGOTIATION_TTL_DAYS * 86_400_000);
  });

  it("treats a null expiry as never expiring", () => {
    expect(isExpired(null)).toBe(false);
  });

  it("detects a lapsed negotiation", () => {
    const now = new Date("2026-08-10T12:00:00Z");
    expect(isExpired(new Date("2026-08-09T12:00:00Z"), now)).toBe(true);
    expect(isExpired(new Date("2026-08-11T12:00:00Z"), now)).toBe(false);
  });
});
