import { describe, expect, it } from "vitest";
import {
  CHECKOUT_STEPS,
  canSubmitCheckout,
  describeCancellationPolicy,
  emptyCheckout,
  rentalDays,
  toBookingPayload,
  unavailableDays,
  validateCheckoutStep,
  type CheckoutValues,
} from "../../../src/features/booking/checkoutModel";
import type { Car } from "../../../src/shared/api/cars";

const TODAY = "2026-08-04";

const car = {
  blockedDates: ["2026-08-20", "2026-08-21"],
  deliveryAvailable: true,
  deliveryFee: 150,
  minRentalDays: 2,
  maxRentalDays: 30,
  cancellationRefundPct: 50,
  cancellationCutoffHours: 24,
} as unknown as Car;

const good: CheckoutValues = {
  ...emptyCheckout,
  startDate: "2026-08-10",
  endDate: "2026-08-13",
  acceptedPolicy: true,
};

describe("rentalDays", () => {
  it("counts whole days between two ISO dates", () => {
    expect(rentalDays("2026-08-10", "2026-08-13")).toBe(3);
  });

  it("returns 0 for an empty, inverted or same-day range", () => {
    expect(rentalDays("", "")).toBe(0);
    expect(rentalDays("2026-08-13", "2026-08-10")).toBe(0);
    expect(rentalDays("2026-08-10", "2026-08-10")).toBe(0);
  });

  it("returns 0 rather than NaN for unparseable input", () => {
    expect(rentalDays("hier", "2026-08-13")).toBe(0);
  });
});

describe("unavailableDays", () => {
  it("finds nothing when the window is clear", () => {
    expect(unavailableDays(car, good)).toEqual([]);
  });

  it("lists exactly the blocked days inside the window", () => {
    expect(
      unavailableDays(car, { ...good, startDate: "2026-08-19", endDate: "2026-08-23" })
    ).toEqual(["2026-08-20", "2026-08-21"]);
  });

  it("treats the return day as free — it belongs to the next renter", () => {
    expect(
      unavailableDays(car, { ...good, startDate: "2026-08-18", endDate: "2026-08-20" })
    ).toEqual([]);
  });

  it("returns nothing for an unusable range instead of throwing", () => {
    expect(unavailableDays(car, { ...good, startDate: "", endDate: "" })).toEqual([]);
  });
});

describe("validateCheckoutStep — dates", () => {
  it("accepts a clear future window of a permitted length", () => {
    expect(validateCheckoutStep("dates", good, car, TODAY)).toEqual({});
  });

  it("requires both dates", () => {
    const errors = validateCheckoutStep("dates", emptyCheckout, car, TODAY);
    expect(errors.startDate).toBeDefined();
    expect(errors.endDate).toBeDefined();
  });

  it("rejects a start date in the past but accepts today", () => {
    expect(
      validateCheckoutStep("dates", { ...good, startDate: "2026-08-01" }, car, TODAY).startDate
    ).toBeDefined();
    expect(
      validateCheckoutStep("dates", { ...good, startDate: TODAY, endDate: "2026-08-07" }, car, TODAY)
        .startDate
    ).toBeUndefined();
  });

  it("rejects an inverted range", () => {
    expect(
      validateCheckoutStep("dates", { ...good, startDate: "2026-08-13", endDate: "2026-08-10" }, car, TODAY)
        .endDate
    ).toBeDefined();
  });

  it("enforces the vehicle's minimum and maximum duration", () => {
    expect(
      validateCheckoutStep("dates", { ...good, endDate: "2026-08-11" }, car, TODAY).endDate
    ).toContain("minimale");
    expect(
      validateCheckoutStep("dates", { ...good, endDate: "2026-09-20" }, car, TODAY).endDate
    ).toContain("maximale");
  });

  it("reports a clash with days the vehicle is already booked", () => {
    const errors = validateCheckoutStep(
      "dates",
      { ...good, startDate: "2026-08-19", endDate: "2026-08-23" },
      car,
      TODAY
    );
    expect(errors.endDate).toContain("2026-08-20");
  });
});

describe("validateCheckoutStep — options", () => {
  it("has nothing to check when delivery isn't wanted", () => {
    expect(validateCheckoutStep("options", good, car, TODAY)).toEqual({});
  });

  it("requires a real address once delivery is chosen", () => {
    expect(
      validateCheckoutStep("options", { ...good, deliveryRequested: true }, car, TODAY).deliveryAddress
    ).toBeDefined();
    expect(
      validateCheckoutStep(
        "options",
        { ...good, deliveryRequested: true, deliveryAddress: "  abc  " },
        car,
        TODAY
      ).deliveryAddress
    ).toBeDefined();
    expect(
      validateCheckoutStep(
        "options",
        { ...good, deliveryRequested: true, deliveryAddress: "12 rue Hassan II, Casablanca" },
        car,
        TODAY
      )
    ).toEqual({});
  });

  it("refuses delivery on a vehicle that doesn't offer it", () => {
    const noDelivery = { ...car, deliveryAvailable: false } as Car;
    expect(
      validateCheckoutStep(
        "options",
        { ...good, deliveryRequested: true, deliveryAddress: "12 rue Hassan II" },
        noDelivery,
        TODAY
      ).deliveryRequested
    ).toBeDefined();
  });
});

describe("validateCheckoutStep — review", () => {
  it("requires the cancellation policy to be accepted", () => {
    expect(
      validateCheckoutStep("review", { ...good, acceptedPolicy: false }, car, TODAY).acceptedPolicy
    ).toBeDefined();
    expect(validateCheckoutStep("review", good, car, TODAY)).toEqual({});
  });
});

describe("canSubmitCheckout", () => {
  it("is true only when every step passes", () => {
    expect(canSubmitCheckout(good, car, TODAY)).toBe(true);
    expect(canSubmitCheckout({ ...good, acceptedPolicy: false }, car, TODAY)).toBe(false);
    expect(canSubmitCheckout({ ...good, endDate: "2026-08-11" }, car, TODAY)).toBe(false);
    expect(canSubmitCheckout(emptyCheckout, car, TODAY)).toBe(false);
  });
});

describe("toBookingPayload", () => {
  it("never includes a price — the server decides what it costs", () => {
    const payload = toBookingPayload("car-1", good) as Record<string, unknown>;
    expect("pricePerDay" in payload).toBe(false);
    expect("totalPrice" in payload).toBe(false);
  });

  it("carries the dates and payment method", () => {
    expect(toBookingPayload("car-1", good)).toMatchObject({
      carId: "car-1",
      startDate: "2026-08-10",
      endDate: "2026-08-13",
      paymentMethod: "card",
      deliveryRequested: false,
    });
  });

  it("omits an address when delivery isn't requested", () => {
    const payload = toBookingPayload("car-1", {
      ...good,
      deliveryRequested: false,
      deliveryAddress: "12 rue Hassan II",
    }) as Record<string, unknown>;
    expect("deliveryAddress" in payload).toBe(false);
  });

  it("trims and includes the address when delivery is requested", () => {
    expect(
      toBookingPayload("car-1", {
        ...good,
        deliveryRequested: true,
        deliveryAddress: "  12 rue Hassan II  ",
      })
    ).toMatchObject({ deliveryRequested: true, deliveryAddress: "12 rue Hassan II" });
  });

  it("omits an empty pickup location rather than sending a blank string", () => {
    const payload = toBookingPayload("car-1", { ...good, pickupLocation: "   " }) as Record<
      string,
      unknown
    >;
    expect("pickupLocation" in payload).toBe(false);
  });

  it("passes the negotiation id through when one applies", () => {
    expect(toBookingPayload("car-1", good, "nego-1")).toMatchObject({ negotiationId: "nego-1" });
    expect(toBookingPayload("car-1", good)).not.toHaveProperty("negotiationId");
  });
});

describe("describeCancellationPolicy", () => {
  it("states the free window, the partial tier and the cutoff", () => {
    const lines = describeCancellationPolicy(car);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatch(/gratuite/i);
    expect(lines[1]).toContain("50 %");
    expect(lines[2]).toContain("24 h");
  });

  it("says plainly when the partial tier refunds nothing", () => {
    const lines = describeCancellationPolicy({
      cancellationRefundPct: 0,
      cancellationCutoffHours: 48,
    } as Car);
    expect(lines[1]).toMatch(/non remboursable/i);
  });
});

describe("CHECKOUT_STEPS", () => {
  it("runs dates → options → payment → review", () => {
    expect(CHECKOUT_STEPS).toEqual(["dates", "options", "payment", "review"]);
  });
});
