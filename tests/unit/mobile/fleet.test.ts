import { describe, expect, it } from "vitest";
import {
  canPublish,
  summariseFleet,
  upsertCar,
} from "../../../mobile/src/features/fleet/useFleet";
import { buildCarQuery } from "../../../mobile/src/api/cars";
import type { OwnedCar } from "../../../shared/types";

function car(overrides: Partial<OwnedCar> & { id: string }): OwnedCar {
  return {
    make: "Dacia",
    model: "Duster",
    year: 2024,
    category: "SUV",
    transmission: "Manual",
    fuel: "Diesel",
    seats: 5,
    city: "Casablanca",
    agencyId: "agency-1",
    agencyName: "Atlas",
    agencyVerified: true,
    basePrice: 400,
    minPrice: 320,
    imageUrl: "https://cdn.test/a.jpg",
    images: [],
    videos: [],
    features: [],
    rating: 0,
    reviewsCount: 0,
    mode: "RENT",
    status: "draft",
    blockedDates: [],
    deliveryAvailable: false,
    deliveryFee: 150,
    weekendSurchargePct: 10,
    weeklyDiscountPct: 10,
    monthlyDiscountPct: 25,
    bookingFlow: "instant",
    minRentalDays: 1,
    maxRentalDays: 90,
    cancellationRefundPct: 50,
    cancellationCutoffHours: 24,
    createdAt: "2026-08-01T00:00:00Z",
    documents: { status: "unuploaded" },
    ...overrides,
  } as OwnedCar;
}

describe("upsertCar", () => {
  it("prepends a car that isn't in the list yet", () => {
    const list = [car({ id: "a" })];
    const next = upsertCar(list, car({ id: "b" }));
    expect(next.map((c) => c.id)).toEqual(["b", "a"]);
  });

  it("replaces in place, keeping the list order stable", () => {
    const list = [car({ id: "a" }), car({ id: "b" }), car({ id: "c" })];
    const next = upsertCar(list, car({ id: "b", basePrice: 999 }));

    expect(next.map((c) => c.id)).toEqual(["a", "b", "c"]);
    expect(next[1]!.basePrice).toBe(999);
  });

  it("does not mutate the input list", () => {
    const list = [car({ id: "a", basePrice: 400 })];
    upsertCar(list, car({ id: "a", basePrice: 999 }));
    expect(list[0]!.basePrice).toBe(400);
  });
});

describe("summariseFleet", () => {
  it("is all zeroes for an empty fleet, with no division by zero", () => {
    expect(summariseFleet([])).toEqual({
      total: 0,
      published: 0,
      drafts: 0,
      archived: 0,
      needingDocuments: 0,
      averagePrice: 0,
    });
  });

  it("counts each status bucket", () => {
    const stats = summariseFleet([
      car({ id: "a", status: "published", documents: { status: "verified" } }),
      car({ id: "b", status: "draft" }),
      car({ id: "c", status: "archived" }),
      car({ id: "d", status: "published", documents: { status: "verified" } }),
    ]);

    expect(stats).toMatchObject({ total: 4, published: 2, drafts: 1, archived: 1 });
  });

  it("averages the price of published listings only", () => {
    const stats = summariseFleet([
      car({ id: "a", status: "published", basePrice: 400, documents: { status: "verified" } }),
      car({ id: "b", status: "published", basePrice: 600, documents: { status: "verified" } }),
      // A draft at an outlandish price must not move the published average.
      car({ id: "c", status: "draft", basePrice: 100000 }),
    ]);

    expect(stats.averagePrice).toBe(500);
  });

  it("flags every listing whose documents are not yet verified", () => {
    const stats = summariseFleet([
      car({ id: "a", documents: { status: "verified" } }),
      car({ id: "b", documents: { status: "pending" } }),
      car({ id: "c", documents: { status: "rejected", rejectionReason: "Illisible" } }),
      car({ id: "d", documents: { status: "unuploaded" } }),
    ]);

    expect(stats.needingDocuments).toBe(3);
  });
});

describe("canPublish", () => {
  it("only allows publication once documents are verified", () => {
    expect(canPublish(car({ id: "a", documents: { status: "verified" } }))).toBe(true);
    for (const status of ["unuploaded", "pending", "rejected"] as const) {
      expect(canPublish(car({ id: "a", documents: { status } })), status).toBe(false);
    }
  });
});

describe("buildCarQuery", () => {
  it("returns an empty string when nothing is filtered", () => {
    expect(buildCarQuery({})).toBe("");
  });

  it("serialises the filters that are set", () => {
    expect(buildCarQuery({ city: "Rabat", maxPrice: 500 })).toBe("?city=Rabat&maxPrice=500");
  });

  it("drops the UI's no-filter sentinels", () => {
    expect(buildCarQuery({ city: "Toutes les villes", category: "Toutes" })).toBe("");
  });

  it("drops empty strings and undefined values", () => {
    expect(buildCarQuery({ search: "", city: undefined, sort: "price_asc" })).toBe("?sort=price_asc");
  });

  it("percent-encodes values so accents and spaces survive", () => {
    expect(buildCarQuery({ city: "Fès" })).toBe("?city=F%C3%A8s");
    expect(buildCarQuery({ search: "BMW Serie 5" })).toBe("?search=BMW%20Serie%205");
  });

  it("serialises booleans and numbers", () => {
    expect(buildCarQuery({ deliveryOnly: true, page: 2 })).toBe("?deliveryOnly=true&page=2");
  });
});
