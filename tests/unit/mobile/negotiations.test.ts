import { describe, expect, it } from "vitest";
import {
  NEGOTIATION_STATUS_LABELS,
  canDecide,
  canOffer,
  turnLabel,
  type Negotiation,
  type NegotiationStatus,
} from "../../../mobile/src/api/negotiations";

function thread(
  overrides: Partial<Pick<Negotiation, "status" | "currentOfferBy" | "roundsRemaining">> = {}
) {
  return {
    status: "open" as NegotiationStatus,
    currentOfferBy: "renter" as const,
    roundsRemaining: 3,
    ...overrides,
  };
}

describe("canOffer", () => {
  it("gives the turn to whoever did not make the standing offer", () => {
    // The renter offered, so it is the agency's move.
    expect(canOffer(thread({ currentOfferBy: "renter" }), "agency")).toBe(true);
    expect(canOffer(thread({ currentOfferBy: "renter" }), "renter")).toBe(false);

    expect(canOffer(thread({ currentOfferBy: "agency" }), "renter")).toBe(true);
    expect(canOffer(thread({ currentOfferBy: "agency" }), "agency")).toBe(false);
  });

  it("closes the floor once the round budget is spent", () => {
    expect(canOffer(thread({ currentOfferBy: "agency", roundsRemaining: 0 }), "renter")).toBe(false);
  });

  it("closes the floor on a settled negotiation", () => {
    for (const status of ["accepted", "declined", "converted"] as const) {
      expect(canOffer(thread({ status, currentOfferBy: "agency" }), "renter"), status).toBe(false);
    }
  });
});

describe("canDecide", () => {
  it("offers accept/decline to the agency when the renter has an offer standing", () => {
    expect(canDecide(thread({ currentOfferBy: "renter" }), "agency")).toBe(true);
  });

  it("never offers it to the renter — nobody accepts their own offer", () => {
    expect(canDecide(thread({ currentOfferBy: "renter" }), "renter")).toBe(false);
    expect(canDecide(thread({ currentOfferBy: "agency" }), "renter")).toBe(false);
  });

  it("does not offer it when the agency's own counter is standing", () => {
    expect(canDecide(thread({ currentOfferBy: "agency" }), "agency")).toBe(false);
  });

  it("does not offer it on a settled negotiation", () => {
    expect(canDecide(thread({ status: "accepted", currentOfferBy: "renter" }), "agency")).toBe(false);
  });
});

describe("turnLabel", () => {
  it("tells each side whether the ball is in their court", () => {
    expect(turnLabel(thread({ currentOfferBy: "renter" }), "agency")).toBe("À vous de répondre");
    expect(turnLabel(thread({ currentOfferBy: "renter" }), "renter")).toBe("En attente de réponse");
  });

  it("reports the outcome once the negotiation is settled", () => {
    expect(turnLabel(thread({ status: "accepted" }), "renter")).toBe("Acceptée");
    expect(turnLabel(thread({ status: "declined" }), "agency")).toBe("Refusée");
    expect(turnLabel(thread({ status: "converted" }), "renter")).toBe("Réservée");
  });
});

describe("NEGOTIATION_STATUS_LABELS", () => {
  it("labels every status", () => {
    expect(Object.keys(NEGOTIATION_STATUS_LABELS).sort()).toEqual([
      "accepted",
      "converted",
      "declined",
      "open",
    ]);
  });
});
