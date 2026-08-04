import { describe, expect, it } from "vitest";
import {
  emptyForm,
  estimateMonthlyRevenue,
  formFromCar,
  STEPS,
  stepForField,
  toCarInput,
  validateAll,
  validateStep,
  type FormValues,
} from "../../../src/features/fleet/carFormModel";
import type { OwnedCar } from "../../../src/shared/api/cars";

const valid: FormValues = {
  ...emptyForm,
  make: "Dacia",
  model: "Duster",
  city: "Casablanca",
  imageUrl: "https://cdn.khtaarcar.test/duster.jpg",
  basePrice: "400",
  minPrice: "320",
};

describe("validateStep — vehicle", () => {
  it("passes with the required identity fields filled", () => {
    expect(validateStep("vehicle", valid)).toEqual({});
  });

  it("requires make, model and city", () => {
    const errors = validateStep("vehicle", { ...valid, make: "  ", model: "", city: "" });
    expect(Object.keys(errors).sort()).toEqual(["city", "make", "model"]);
  });

  it("bounds the year to something plausible", () => {
    expect(validateStep("vehicle", { ...valid, year: "1980" }).year).toBeDefined();
    expect(validateStep("vehicle", { ...valid, year: "2999" }).year).toBeDefined();
    expect(validateStep("vehicle", { ...valid, year: "not-a-year" }).year).toBeDefined();
    expect(validateStep("vehicle", { ...valid, year: "2024" }).year).toBeUndefined();
  });

  it("bounds the seat count", () => {
    expect(validateStep("vehicle", { ...valid, seats: "0" }).seats).toBeDefined();
    expect(validateStep("vehicle", { ...valid, seats: "13" }).seats).toBeDefined();
    expect(validateStep("vehicle", { ...valid, seats: "5" }).seats).toBeUndefined();
  });

  it("treats mileage as optional but numeric when present", () => {
    expect(validateStep("vehicle", { ...valid, mileageKm: "" }).mileageKm).toBeUndefined();
    expect(validateStep("vehicle", { ...valid, mileageKm: "abc" }).mileageKm).toBeDefined();
  });
});

describe("validateStep — media", () => {
  it("requires an HTTPS main photo", () => {
    expect(validateStep("media", { ...valid, imageUrl: "" }).imageUrl).toBeDefined();
    expect(
      validateStep("media", { ...valid, imageUrl: "http://cdn.khtaarcar.test/x.jpg" }).imageUrl
    ).toBeDefined();
    expect(validateStep("media", valid).imageUrl).toBeUndefined();
  });

  it("checks every extra photo and video link", () => {
    const withBadPhoto = {
      ...valid,
      images: "https://ok.test/a.jpg\nhttp://insecure.test/b.jpg",
    };
    expect(validateStep("media", withBadPhoto).images).toBeDefined();

    const allGood = { ...valid, images: "https://ok.test/a.jpg\nhttps://ok.test/b.jpg" };
    expect(validateStep("media", allGood).images).toBeUndefined();
  });

  it("accepts an empty extras list", () => {
    expect(validateStep("media", { ...valid, images: "", videos: "" })).toEqual({});
  });
});

describe("validateStep — pricing", () => {
  it("passes with a floor at or below the daily rate", () => {
    expect(validateStep("pricing", valid)).toEqual({});
    expect(validateStep("pricing", { ...valid, minPrice: "400" })).toEqual({});
  });

  it("rejects a floor above the daily rate — the rule the server also enforces", () => {
    expect(validateStep("pricing", { ...valid, minPrice: "900" }).minPrice).toContain("plancher");
  });

  it("rejects non-positive prices", () => {
    expect(validateStep("pricing", { ...valid, basePrice: "0" }).basePrice).toBeDefined();
    expect(validateStep("pricing", { ...valid, basePrice: "-5" }).basePrice).toBeDefined();
  });

  it("requires a sale price for SELL and BOTH, but not for RENT", () => {
    expect(validateStep("pricing", { ...valid, mode: "RENT" }).salePrice).toBeUndefined();
    expect(validateStep("pricing", { ...valid, mode: "SELL" }).salePrice).toBeDefined();
    expect(validateStep("pricing", { ...valid, mode: "BOTH" }).salePrice).toBeDefined();
    expect(
      validateStep("pricing", { ...valid, mode: "SELL", salePrice: "180000" }).salePrice
    ).toBeUndefined();
  });

  it("bounds every percentage to 0-100", () => {
    expect(
      validateStep("pricing", { ...valid, weekendSurchargePct: "150" }).weekendSurchargePct
    ).toBeDefined();
    expect(
      validateStep("pricing", { ...valid, weeklyDiscountPct: "-1" }).weeklyDiscountPct
    ).toBeDefined();
    expect(
      validateStep("pricing", { ...valid, monthlyDiscountPct: "100" }).monthlyDiscountPct
    ).toBeUndefined();
  });

  it("only checks the delivery fee when delivery is offered", () => {
    expect(
      validateStep("pricing", { ...valid, deliveryAvailable: false, deliveryFee: "" }).deliveryFee
    ).toBeUndefined();
    expect(
      validateStep("pricing", { ...valid, deliveryAvailable: true, deliveryFee: "" }).deliveryFee
    ).toBeDefined();
  });
});

describe("validateStep — policy", () => {
  it("rejects a maximum shorter than the minimum", () => {
    expect(
      validateStep("policy", { ...valid, minRentalDays: "10", maxRentalDays: "3" }).maxRentalDays
    ).toBeDefined();
  });

  it("accepts equal minimum and maximum", () => {
    expect(validateStep("policy", { ...valid, minRentalDays: "5", maxRentalDays: "5" })).toEqual({});
  });

  it("bounds the cancellation cutoff to a week", () => {
    expect(
      validateStep("policy", { ...valid, cancellationCutoffHours: "200" }).cancellationCutoffHours
    ).toBeDefined();
    expect(
      validateStep("policy", { ...valid, cancellationCutoffHours: "0" }).cancellationCutoffHours
    ).toBeUndefined();
  });
});

describe("validateAll", () => {
  it("is clean for a fully valid form", () => {
    expect(validateAll(valid)).toEqual({});
  });

  it("collects problems across every step at once", () => {
    const broken = { ...emptyForm, minRentalDays: "10", maxRentalDays: "1" };
    const errors = validateAll(broken);
    expect(errors.make).toBeDefined(); // vehicle
    expect(errors.imageUrl).toBeDefined(); // media
    expect(errors.basePrice).toBeDefined(); // pricing
    expect(errors.maxRentalDays).toBeDefined(); // policy
  });
});

describe("stepForField", () => {
  it("routes each field to the step that owns it", () => {
    expect(stepForField("make")).toBe("vehicle");
    expect(stepForField("imageUrl")).toBe("media");
    expect(stepForField("minPrice")).toBe("pricing");
    expect(stepForField("maxRentalDays")).toBe("policy");
  });

  it("returns undefined for a field it doesn't know", () => {
    expect(stepForField("nonexistent")).toBeUndefined();
  });

  it("covers every field the form can produce", () => {
    // Guards against a new field being added without a step, which would
    // make its server-side error invisible to the user.
    const input = toCarInput(valid) as unknown as Record<string, unknown>;
    const unmapped = Object.keys(input).filter((key) => stepForField(key) === undefined);
    expect(unmapped).toEqual([]);
  });
});

describe("toCarInput", () => {
  it("coerces the string form into the typed payload", () => {
    const input = toCarInput(valid);
    expect(input.year).toBe(Number(valid.year));
    expect(input.seats).toBe(5);
    expect(input.basePrice).toBe(400);
    expect(input.minPrice).toBe(320);
    expect(typeof input.deliveryAvailable).toBe("boolean");
  });

  it("splits lists on both newlines and commas, trimming blanks", () => {
    const input = toCarInput({
      ...valid,
      images: "https://a.test/1.jpg\n\n https://a.test/2.jpg ",
      features: "Climatisation, GPS ,, Bluetooth",
    });
    expect(input.images).toEqual(["https://a.test/1.jpg", "https://a.test/2.jpg"]);
    expect(input.features).toEqual(["Climatisation", "GPS", "Bluetooth"]);
  });

  it("omits optional fields rather than sending empty strings", () => {
    const input = toCarInput(valid) as unknown as Record<string, unknown>;
    expect("salePrice" in input).toBe(false);
    expect("description" in input).toBe(false);
    expect("plate" in input).toBe(false);
    expect("mileageKm" in input).toBe(false);
  });

  it("includes optional fields once filled in", () => {
    const input = toCarInput({
      ...valid,
      mode: "BOTH",
      salePrice: "180000",
      description: "  Entretien récent  ",
      plate: "12345-A-6",
      mileageKm: "45000",
    });
    expect(input.salePrice).toBe(180000);
    expect(input.description).toBe("Entretien récent");
    expect(input.plate).toBe("12345-A-6");
    expect(input.mileageKm).toBe(45000);
  });
});

describe("formFromCar", () => {
  const car = {
    id: "car-1",
    make: "BMW",
    model: "Serie 5",
    year: 2023,
    category: "Luxury",
    transmission: "Automatic",
    fuel: "Diesel",
    seats: 5,
    city: "Rabat",
    agencyId: "agency-1",
    agencyName: "Atlas",
    agencyVerified: true,
    basePrice: 900,
    minPrice: 700,
    salePrice: 480000,
    imageUrl: "https://cdn.test/bmw.jpg",
    images: ["https://cdn.test/a.jpg", "https://cdn.test/b.jpg"],
    videos: [],
    features: ["GPS", "Cuir"],
    rating: 4.6,
    reviewsCount: 12,
    mode: "BOTH",
    status: "published",
    blockedDates: [],
    deliveryAvailable: true,
    deliveryFee: 200,
    weekendSurchargePct: 15,
    weeklyDiscountPct: 12,
    monthlyDiscountPct: 30,
    bookingFlow: "manual",
    minRentalDays: 2,
    maxRentalDays: 60,
    cancellationRefundPct: 70,
    cancellationCutoffHours: 48,
    createdAt: "2026-08-01T00:00:00Z",
    plate: "9999-B-1",
    mileageKm: 32000,
    description: "Berline haut de gamme",
    documents: { status: "verified" },
  } as unknown as OwnedCar;

  it("round-trips a listing back into a valid form", () => {
    const form = formFromCar(car);
    expect(validateAll(form)).toEqual({});
    expect(form.make).toBe("BMW");
    expect(form.deliveryAvailable).toBe(true);
    expect(form.images).toBe("https://cdn.test/a.jpg\nhttps://cdn.test/b.jpg");
    expect(form.features).toBe("GPS, Cuir");
  });

  it("survives the edit round trip without losing data", () => {
    const input = toCarInput(formFromCar(car));
    expect(input.basePrice).toBe(900);
    expect(input.minPrice).toBe(700);
    expect(input.salePrice).toBe(480000);
    expect(input.bookingFlow).toBe("manual");
    expect(input.cancellationCutoffHours).toBe(48);
  });
});

describe("estimateMonthlyRevenue", () => {
  it("returns zero until a price is entered", () => {
    expect(estimateMonthlyRevenue(emptyForm)).toBe(0);
    expect(estimateMonthlyRevenue({ ...valid, basePrice: "abc" })).toBe(0);
  });

  it("grows with the daily rate", () => {
    const cheap = estimateMonthlyRevenue({ ...valid, basePrice: "300" });
    const dear = estimateMonthlyRevenue({ ...valid, basePrice: "900" });
    expect(dear).toBeGreaterThan(cheap);
  });

  it("scales with occupancy and bottoms out at zero", () => {
    expect(estimateMonthlyRevenue(valid, 0)).toBe(0);
    expect(estimateMonthlyRevenue(valid, 100)).toBeGreaterThan(estimateMonthlyRevenue(valid, 50));
  });

  it("returns a whole number of dirhams", () => {
    expect(Number.isInteger(estimateMonthlyRevenue({ ...valid, basePrice: "333" }))).toBe(true);
  });
});

describe("STEPS", () => {
  it("runs in the order the wizard presents them", () => {
    expect(STEPS).toEqual(["vehicle", "media", "pricing", "policy"]);
  });
});
