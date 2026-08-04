import { describe, expect, it } from "vitest";
import { agent, createActor, createCar, db } from "../support/api";

const VALID_CAR = {
  make: "Dacia",
  model: "Duster",
  year: 2024,
  category: "SUV",
  transmission: "Manual",
  fuel: "Diesel",
  seats: 5,
  city: "Casablanca",
  basePrice: 400,
  minPrice: 320,
  imageUrl: "https://cdn.khtaarcar.test/duster.jpg",
};

/** Creates a car through the API and returns its DTO. */
async function createViaApi(auth: { Authorization: string }, overrides: Record<string, unknown> = {}) {
  const res = await agent().post("/api/cars").set(auth).send({ ...VALID_CAR, ...overrides });
  expect(res.status).toBe(201);
  return res.body;
}

/** Marks a car's documents verified and publishes it, the way an admin would. */
async function publish(carId: string, auth: { Authorization: string }) {
  await db.car.update({ where: { id: carId }, data: { docStatus: "verified" } });
  const res = await agent().patch(`/api/cars/${carId}/status`).set(auth).send({ status: "published" });
  expect(res.status).toBe(200);
  return res.body;
}

describe("POST /api/cars", () => {
  it("creates a listing as a draft, never immediately visible", async () => {
    const owner = await createActor("agency");
    const car = await createViaApi(owner.auth);

    expect(car.status).toBe("draft");
    expect(car.agencyId).toBe(owner.agencyId);
    expect(car.bookingFlow).toBe("instant");
    expect(car.weekendSurchargePct).toBe(10);
  });

  it("refuses a renter", async () => {
    const renter = await createActor("renter");
    const res = await agent().post("/api/cars").set(renter.auth).send(VALID_CAR);
    expect(res.status).toBe(403);
  });

  it("refuses an anonymous caller", async () => {
    expect((await agent().post("/api/cars").send(VALID_CAR)).status).toBe(401);
  });

  it("rejects a floor price above the daily rate", async () => {
    const owner = await createActor("agency");
    const res = await agent()
      .post("/api/cars")
      .set(owner.auth)
      .send({ ...VALID_CAR, basePrice: 300, minPrice: 500 });

    expect(res.status).toBe(422);
    expect(res.body.details).toHaveProperty("minPrice");
  });

  it("requires a sale price when the vehicle is for sale", async () => {
    const owner = await createActor("agency");
    const res = await agent()
      .post("/api/cars")
      .set(owner.auth)
      .send({ ...VALID_CAR, mode: "SELL" });

    expect(res.status).toBe(422);
    expect(res.body.details).toHaveProperty("salePrice");
  });

  it("rejects a max rental shorter than the minimum", async () => {
    const owner = await createActor("agency");
    const res = await agent()
      .post("/api/cars")
      .set(owner.auth)
      .send({ ...VALID_CAR, minRentalDays: 10, maxRentalDays: 3 });

    expect(res.status).toBe(422);
  });

  it("rejects insecure media URLs", async () => {
    const owner = await createActor("agency");
    const res = await agent()
      .post("/api/cars")
      .set(owner.auth)
      .send({ ...VALID_CAR, imageUrl: "http://cdn.khtaarcar.test/x.jpg" });

    expect(res.status).toBe(422);
  });
});

describe("publication gate", () => {
  it("refuses to publish a car whose documents are not verified", async () => {
    const owner = await createActor("agency");
    const car = await createViaApi(owner.auth);

    const res = await agent()
      .patch(`/api/cars/${car.id}/status`)
      .set(owner.auth)
      .send({ status: "published" });

    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/documents/i);
  });

  it("publishes once the documents are verified", async () => {
    const owner = await createActor("agency");
    const car = await createViaApi(owner.auth);
    const published = await publish(car.id, owner.auth);

    expect(published.status).toBe("published");
  });

  it("lets an admin publish regardless, for support overrides", async () => {
    const owner = await createActor("agency");
    const admin = await createActor("admin");
    const car = await createViaApi(owner.auth);

    const res = await agent()
      .patch(`/api/cars/${car.id}/status`)
      .set(admin.auth)
      .send({ status: "published" });

    expect(res.status).toBe(200);
  });

  it("archiving takes a listing out of search immediately", async () => {
    const owner = await createActor("agency");
    const car = await createViaApi(owner.auth);
    await publish(car.id, owner.auth);

    await agent().patch(`/api/cars/${car.id}/status`).set(owner.auth).send({ status: "archived" });

    const search = await agent().get("/api/cars");
    expect(search.body.items).toHaveLength(0);
  });
});

describe("GET /api/cars (search)", () => {
  it("returns only published listings", async () => {
    const owner = await createActor("agency");
    const visible = await createViaApi(owner.auth);
    await publish(visible.id, owner.auth);
    await createViaApi(owner.auth, { model: "Sandero" }); // stays a draft

    const res = await agent().get("/api/cars");

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].model).toBe("Duster");
    expect(res.body.total).toBe(1);
  });

  it("never leaks the negotiation floor to an anonymous searcher", async () => {
    const owner = await createActor("agency");
    const car = await createViaApi(owner.auth);
    await publish(car.id, owner.auth);

    const res = await agent().get("/api/cars");
    expect(res.body.items[0]).not.toHaveProperty("minPrice");
    expect(res.body.items[0]).not.toHaveProperty("plate");
  });

  it("filters by city, category and price range", async () => {
    const owner = await createActor("agency");
    const casa = await createViaApi(owner.auth, { city: "Casablanca", basePrice: 400 });
    const rabat = await createViaApi(owner.auth, {
      city: "Rabat",
      basePrice: 900,
      category: "Luxury",
      model: "Serie 5",
      make: "BMW",
    });
    await publish(casa.id, owner.auth);
    await publish(rabat.id, owner.auth);

    const byCity = await agent().get("/api/cars?city=Casablanca");
    expect(byCity.body.items).toHaveLength(1);

    const byCategory = await agent().get("/api/cars?category=Luxury");
    expect(byCategory.body.items[0].make).toBe("BMW");

    const byPrice = await agent().get("/api/cars?maxPrice=500");
    expect(byPrice.body.items).toHaveLength(1);
    expect(byPrice.body.items[0].basePrice).toBe(400);
  });

  it("matches make, model or city in a free-text search", async () => {
    const owner = await createActor("agency");
    const car = await createViaApi(owner.auth);
    await publish(car.id, owner.auth);

    for (const term of ["dacia", "DUSTER", "casa"]) {
      const res = await agent().get(`/api/cars?search=${term}`);
      expect(res.body.items.length, term).toBe(1);
    }
  });

  it("sorts by price ascending and descending", async () => {
    const owner = await createActor("agency");
    for (const price of [900, 300, 600]) {
      const car = await createViaApi(owner.auth, { basePrice: price, minPrice: 100 });
      await publish(car.id, owner.auth);
    }

    const asc = await agent().get("/api/cars?sort=price_asc");
    expect(asc.body.items.map((c: { basePrice: number }) => c.basePrice)).toEqual([300, 600, 900]);

    const desc = await agent().get("/api/cars?sort=price_desc");
    expect(desc.body.items.map((c: { basePrice: number }) => c.basePrice)).toEqual([900, 600, 300]);
  });

  it("paginates with an accurate total", async () => {
    const owner = await createActor("agency");
    for (let i = 0; i < 5; i++) {
      const car = await createViaApi(owner.auth, { model: `Modele ${i}` });
      await publish(car.id, owner.auth);
    }

    const page1 = await agent().get("/api/cars?pageSize=2&page=1");
    expect(page1.body.items).toHaveLength(2);
    expect(page1.body.total).toBe(5);
    expect(page1.body.totalPages).toBe(3);

    const page3 = await agent().get("/api/cars?pageSize=2&page=3");
    expect(page3.body.items).toHaveLength(1);
  });

  it("shows BOTH-mode vehicles under a rental search", async () => {
    const owner = await createActor("agency");
    const car = await createViaApi(owner.auth, { mode: "BOTH", salePrice: 180000 });
    await publish(car.id, owner.auth);

    expect((await agent().get("/api/cars?mode=RENT")).body.items).toHaveLength(1);
    expect((await agent().get("/api/cars?mode=SELL")).body.items).toHaveLength(1);
  });

  it("excludes listings blocked across the requested window", async () => {
    const owner = await createActor("agency");
    const car = await createViaApi(owner.auth);
    await publish(car.id, owner.auth);
    await agent()
      .patch(`/api/cars/${car.id}/availability`)
      .set(owner.auth)
      .send({ block: ["2026-09-10"] });

    const clashing = await agent().get("/api/cars?startDate=2026-09-09&endDate=2026-09-12");
    expect(clashing.body.items).toHaveLength(0);

    const clear = await agent().get("/api/cars?startDate=2026-09-01&endDate=2026-09-05");
    expect(clear.body.items).toHaveLength(1);
  });

  it("rejects an absurd page size instead of trying to serve it", async () => {
    expect((await agent().get("/api/cars?pageSize=5000")).status).toBe(422);
  });
});

describe("GET /api/cars/:id", () => {
  it("shows private fields to the owner and hides them from a renter", async () => {
    const owner = await createActor("agency");
    const renter = await createActor("renter");
    const car = await createViaApi(owner.auth, { plate: "12345-A-6" });
    await publish(car.id, owner.auth);

    const asOwner = await agent().get(`/api/cars/${car.id}`).set(owner.auth);
    expect(asOwner.body.minPrice).toBe(320);
    expect(asOwner.body.plate).toBe("12345-A-6");
    expect(asOwner.body.documents).toBeDefined();

    const asRenter = await agent().get(`/api/cars/${car.id}`).set(renter.auth);
    expect(asRenter.body).not.toHaveProperty("minPrice");
    expect(asRenter.body).not.toHaveProperty("documents");
  });

  it("hides a draft from everyone but its owner", async () => {
    const owner = await createActor("agency");
    const other = await createActor("agency");
    const car = await createViaApi(owner.auth);

    expect((await agent().get(`/api/cars/${car.id}`)).status).toBe(404);
    expect((await agent().get(`/api/cars/${car.id}`).set(other.auth)).status).toBe(404);
    expect((await agent().get(`/api/cars/${car.id}`).set(owner.auth)).status).toBe(200);
  });

  it("404s for an unknown id", async () => {
    expect((await agent().get("/api/cars/nope")).status).toBe(404);
  });

  it("ignores a malformed token rather than rejecting the public read", async () => {
    const owner = await createActor("agency");
    const car = await createViaApi(owner.auth);
    await publish(car.id, owner.auth);

    const res = await agent().get(`/api/cars/${car.id}`).set("Authorization", "Bearer garbage");
    expect(res.status).toBe(200);
    expect(res.body).not.toHaveProperty("minPrice");
  });
});

describe("PATCH /api/cars/:id", () => {
  it("updates only the fields sent", async () => {
    const owner = await createActor("agency");
    const car = await createViaApi(owner.auth);

    const res = await agent()
      .patch(`/api/cars/${car.id}`)
      .set(owner.auth)
      .send({ basePrice: 550, description: "Entretien récent" });

    expect(res.status).toBe(200);
    expect(res.body.basePrice).toBe(550);
    expect(res.body.description).toBe("Entretien récent");
    expect(res.body.model).toBe("Duster");
  });

  it("validates the patch against the stored row, not just itself", async () => {
    const owner = await createActor("agency");
    const car = await createViaApi(owner.auth); // basePrice 400

    // Legal in isolation, invalid once merged with the stored basePrice.
    const res = await agent().patch(`/api/cars/${car.id}`).set(owner.auth).send({ minPrice: 900 });

    expect(res.status).toBe(422);
    expect(res.body.details).toHaveProperty("minPrice");
  });

  it("blocks switching to SELL without a sale price", async () => {
    const owner = await createActor("agency");
    const car = await createViaApi(owner.auth);

    const res = await agent().patch(`/api/cars/${car.id}`).set(owner.auth).send({ mode: "SELL" });
    expect(res.status).toBe(422);

    const ok = await agent()
      .patch(`/api/cars/${car.id}`)
      .set(owner.auth)
      .send({ mode: "SELL", salePrice: 180000 });
    expect(ok.status).toBe(200);
  });

  it("stops one agency from editing another's car", async () => {
    const owner = await createActor("agency");
    const intruder = await createActor("agency");
    const car = await createViaApi(owner.auth);

    const res = await agent()
      .patch(`/api/cars/${car.id}`)
      .set(intruder.auth)
      .send({ basePrice: 1 });

    expect(res.status).toBe(403);
    const untouched = await db.car.findUnique({ where: { id: car.id } });
    expect(untouched?.basePrice).toBe(400);
  });

  it("rejects an empty patch", async () => {
    const owner = await createActor("agency");
    const car = await createViaApi(owner.auth);
    expect((await agent().patch(`/api/cars/${car.id}`).set(owner.auth).send({})).status).toBe(422);
  });
});

describe("availability calendar", () => {
  it("blocks and unblocks days, keeping the list sorted and unique", async () => {
    const owner = await createActor("agency");
    const car = await createViaApi(owner.auth);

    const blocked = await agent()
      .patch(`/api/cars/${car.id}/availability`)
      .set(owner.auth)
      .send({ block: ["2026-09-03", "2026-09-01", "2026-09-01"] });

    expect(blocked.body.blockedDates).toEqual(["2026-09-01", "2026-09-03"]);

    const freed = await agent()
      .patch(`/api/cars/${car.id}/availability`)
      .set(owner.auth)
      .send({ unblock: ["2026-09-01"] });

    expect(freed.body.blockedDates).toEqual(["2026-09-03"]);
  });

  it("rejects a malformed date", async () => {
    const owner = await createActor("agency");
    const car = await createViaApi(owner.auth);

    const res = await agent()
      .patch(`/api/cars/${car.id}/availability`)
      .set(owner.auth)
      .send({ block: ["03/09/2026"] });

    expect(res.status).toBe(422);
  });

  it("refuses to block and free the same day in one request", async () => {
    const owner = await createActor("agency");
    const car = await createViaApi(owner.auth);

    const res = await agent()
      .patch(`/api/cars/${car.id}/availability`)
      .set(owner.auth)
      .send({ block: ["2026-09-01"], unblock: ["2026-09-01"] });

    expect(res.status).toBe(422);
  });

  it("is owner-only", async () => {
    const owner = await createActor("agency");
    const intruder = await createActor("agency");
    const car = await createViaApi(owner.auth);

    const res = await agent()
      .patch(`/api/cars/${car.id}/availability`)
      .set(intruder.auth)
      .send({ block: ["2026-09-01"] });

    expect(res.status).toBe(403);
  });
});

describe("vehicle documents", () => {
  it("returns the listing to review on submission", async () => {
    const owner = await createActor("agency");
    const car = await createViaApi(owner.auth);

    const res = await agent()
      .post(`/api/cars/${car.id}/documents`)
      .set(owner.auth)
      .send({
        registrationDocUrl: "https://cdn.khtaarcar.test/carte-grise.pdf",
        insuranceDocUrl: "https://cdn.khtaarcar.test/assurance.pdf",
      });

    expect(res.status).toBe(200);
    expect(res.body.documents.status).toBe("pending");
    expect(res.body.documents.registration).toContain("carte-grise");
  });

  it("clears a previous rejection reason", async () => {
    const owner = await createActor("agency");
    const car = await createViaApi(owner.auth);
    await db.car.update({
      where: { id: car.id },
      data: { docStatus: "rejected", docRejectionReason: "Carte grise illisible" },
    });

    const res = await agent()
      .post(`/api/cars/${car.id}/documents`)
      .set(owner.auth)
      .send({ registrationDocUrl: "https://cdn.khtaarcar.test/lisible.pdf" });

    expect(res.body.documents.rejectionReason).toBeUndefined();
  });

  it("is owner-only", async () => {
    const owner = await createActor("agency");
    const intruder = await createActor("agency");
    const car = await createViaApi(owner.auth);

    const res = await agent()
      .post(`/api/cars/${car.id}/documents`)
      .set(intruder.auth)
      .send({ registrationDocUrl: "https://cdn.khtaarcar.test/x.pdf" });

    expect(res.status).toBe(403);
  });
});

describe("GET /api/cars/agency/:agencyId", () => {
  it("lists the whole fleet, drafts included, with private fields", async () => {
    const owner = await createActor("agency");
    await createViaApi(owner.auth);
    const published = await createViaApi(owner.auth, { model: "Sandero" });
    await publish(published.id, owner.auth);

    const res = await agent().get(`/api/cars/agency/${owner.agencyId}`).set(owner.auth);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0]).toHaveProperty("minPrice");
  });

  it("refuses to show one agency another's fleet", async () => {
    const owner = await createActor("agency");
    const intruder = await createActor("agency");

    const res = await agent().get(`/api/cars/agency/${owner.agencyId}`).set(intruder.auth);
    expect(res.status).toBe(403);
  });
});

describe("POST /api/cars/quote", () => {
  async function publishedCar() {
    const owner = await createActor("agency");
    const car = await createViaApi(owner.auth);
    await publish(car.id, owner.auth);
    return { owner, car };
  }

  it("returns a full breakdown for a valid window", async () => {
    const { car } = await publishedCar();

    const res = await agent()
      .post("/api/cars/quote")
      .send({ carId: car.id, startDate: "2026-08-03", endDate: "2026-08-06" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ days: 3, baseSubtotal: 1200, available: true });
    expect(res.body.totalPrice).toBe(1440);
  });

  it("is available to anonymous visitors", async () => {
    const { car } = await publishedCar();
    const res = await agent()
      .post("/api/cars/quote")
      .send({ carId: car.id, startDate: "2026-08-03", endDate: "2026-08-05" });

    expect(res.status).toBe(200);
  });

  it("reports a blocked window as unavailable rather than quoting it silently", async () => {
    const { owner, car } = await publishedCar();
    await agent()
      .patch(`/api/cars/${car.id}/availability`)
      .set(owner.auth)
      .send({ block: ["2026-08-04"] });

    const res = await agent()
      .post("/api/cars/quote")
      .send({ carId: car.id, startDate: "2026-08-03", endDate: "2026-08-06" });

    expect(res.body.available).toBe(false);
  });

  it("refuses delivery on a vehicle that doesn't offer it", async () => {
    const { car } = await publishedCar();

    const res = await agent()
      .post("/api/cars/quote")
      .send({ carId: car.id, startDate: "2026-08-03", endDate: "2026-08-05", delivery: true });

    expect(res.status).toBe(422);
  });

  it("enforces the vehicle's minimum and maximum rental length", async () => {
    const owner = await createActor("agency");
    const car = await createViaApi(owner.auth, { minRentalDays: 3, maxRentalDays: 10 });
    await publish(car.id, owner.auth);

    const tooShort = await agent()
      .post("/api/cars/quote")
      .send({ carId: car.id, startDate: "2026-08-03", endDate: "2026-08-04" });
    expect(tooShort.status).toBe(422);

    const tooLong = await agent()
      .post("/api/cars/quote")
      .send({ carId: car.id, startDate: "2026-08-03", endDate: "2026-08-20" });
    expect(tooLong.status).toBe(422);
  });

  it("rejects an inverted date range", async () => {
    const { car } = await publishedCar();
    const res = await agent()
      .post("/api/cars/quote")
      .send({ carId: car.id, startDate: "2026-08-10", endDate: "2026-08-03" });

    expect(res.status).toBe(422);
  });

  it("404s for an unpublished vehicle", async () => {
    const owner = await createActor("agency");
    const car = await createViaApi(owner.auth);

    const res = await agent()
      .post("/api/cars/quote")
      .send({ carId: car.id, startDate: "2026-08-03", endDate: "2026-08-05" });

    expect(res.status).toBe(404);
  });
});

describe("DELETE /api/cars/:id", () => {
  it("removes the owner's own listing", async () => {
    const owner = await createActor("agency");
    const car = await createCar(owner.agencyId!);

    expect((await agent().delete(`/api/cars/${car.id}`).set(owner.auth)).status).toBe(204);
    expect(await db.car.count()).toBe(0);
  });

  it("refuses another agency's listing", async () => {
    const owner = await createActor("agency");
    const intruder = await createActor("agency");
    const car = await createCar(owner.agencyId!);

    expect((await agent().delete(`/api/cars/${car.id}`).set(intruder.auth)).status).toBe(403);
    expect(await db.car.count()).toBe(1);
  });
});
