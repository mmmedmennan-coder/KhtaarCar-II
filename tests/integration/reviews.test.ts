import { describe, expect, it } from "vitest";
import { agent, createActor, createCar, db, type TestActor } from "../support/api";

async function publishedCar(agencyId: string) {
  const car = await createCar(agencyId);
  return db.car.update({
    where: { id: car.id },
    data: { status: "published", docStatus: "verified" },
  });
}

async function verifiedRenter(): Promise<TestActor> {
  const renter = await createActor("renter");
  await db.user.update({
    where: { id: renter.id },
    data: { docStatus: "verified", emailVerifiedAt: new Date(), status: "verified" },
  });
  return renter;
}

/** A finished rental — the only thing that can be reviewed. */
async function completedRental(status: "completed" | "cancelled" | "approved" = "completed") {
  const owner = await createActor("agency");
  const renter = await verifiedRenter();
  const car = await publishedCar(owner.agencyId!);

  const endDate = new Date(Date.now() - 2 * 86_400_000);
  const booking = await db.booking.create({
    data: {
      carId: car.id,
      renterId: renter.id,
      agencyId: owner.agencyId!,
      startDate: new Date(endDate.getTime() - 3 * 86_400_000),
      endDate,
      pricePerDay: 400,
      totalPrice: 1440,
      status,
      paymentMethod: "card",
      paymentStatus: "payout_released",
      reservedDays: [],
    },
  });

  return { owner, renter, car, booking };
}

const REVIEW = { rating: 5, text: "Véhicule impeccable et agence très professionnelle." };

describe("POST /api/reviews", () => {
  it("lets a renter review a rental they completed", async () => {
    const { renter, booking } = await completedRental();

    const res = await agent()
      .post("/api/reviews")
      .set(renter.auth)
      .send({ bookingId: booking.id, ...REVIEW });

    expect(res.status).toBe(201);
    expect(res.body.rating).toBe(5);
    expect(res.body.direction).toBe("renter_to_agency");
  });

  it("refuses a review from someone who never rented the car", async () => {
    const { booking } = await completedRental();
    const stranger = await verifiedRenter();

    const res = await agent()
      .post("/api/reviews")
      .set(stranger.auth)
      .send({ bookingId: booking.id, ...REVIEW });

    // 404, not 403: a stranger should not learn the booking exists.
    expect(res.status).toBe(404);
    expect(await db.review.count()).toBe(0);
  });

  it("refuses a review on a rental that never happened", async () => {
    const { renter, booking } = await completedRental("cancelled");

    const res = await agent()
      .post("/api/reviews")
      .set(renter.auth)
      .send({ bookingId: booking.id, ...REVIEW });

    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/qui a eu lieu/i);
  });

  it("refuses a review on a rental that has not started", async () => {
    const { renter, booking } = await completedRental("approved");

    const res = await agent()
      .post("/api/reviews")
      .set(renter.auth)
      .send({ bookingId: booking.id, ...REVIEW });

    expect(res.status).toBe(409);
  });

  it("allows only one review per booking per side", async () => {
    const { renter, booking } = await completedRental();
    await agent().post("/api/reviews").set(renter.auth).send({ bookingId: booking.id, ...REVIEW });

    const again = await agent()
      .post("/api/reviews")
      .set(renter.auth)
      .send({ bookingId: booking.id, rating: 1, text: "En fait je change d'avis complètement." });

    expect(again.status).toBe(409);
    expect(await db.review.count()).toBe(1);
  });

  it("lets both sides review the same booking independently", async () => {
    const { owner, renter, booking } = await completedRental();

    const renterSide = await agent()
      .post("/api/reviews")
      .set(renter.auth)
      .send({ bookingId: booking.id, ...REVIEW });
    const agencySide = await agent()
      .post("/api/reviews")
      .set(owner.auth)
      .send({ bookingId: booking.id, rating: 4, text: "Locataire ponctuel, véhicule rendu propre." });

    expect(renterSide.status).toBe(201);
    expect(agencySide.status).toBe(201);
    expect(agencySide.body.direction).toBe("agency_to_renter");
    expect(agencySide.body.subjectUserId).toBe(renter.id);
  });

  it("derives the direction from the caller, ignoring anything they send", async () => {
    const { renter, booking } = await completedRental();

    const res = await agent()
      .post("/api/reviews")
      .set(renter.auth)
      .send({ bookingId: booking.id, direction: "agency_to_renter", ...REVIEW });

    expect(res.body.direction).toBe("renter_to_agency");
  });

  it("refuses a review outside the 60-day window", async () => {
    const { renter, booking } = await completedRental();
    await db.booking.update({
      where: { id: booking.id },
      data: { endDate: new Date(Date.now() - 90 * 86_400_000) },
    });

    const res = await agent()
      .post("/api/reviews")
      .set(renter.auth)
      .send({ bookingId: booking.id, ...REVIEW });

    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/60 jours/);
  });

  it("validates the rating and the text", async () => {
    const { renter, booking } = await completedRental();

    for (const bad of [
      { rating: 0, text: REVIEW.text },
      { rating: 6, text: REVIEW.text },
      { rating: 4.5, text: REVIEW.text },
      { rating: 5, text: "court" },
    ]) {
      const res = await agent()
        .post("/api/reviews")
        .set(renter.auth)
        .send({ bookingId: booking.id, ...bad });
      expect(res.status, JSON.stringify(bad)).toBe(422);
    }
  });

  it("401s without a token", async () => {
    const { booking } = await completedRental();
    expect((await agent().post("/api/reviews").send({ bookingId: booking.id, ...REVIEW })).status).toBe(
      401
    );
  });
});

describe("rating aggregates", () => {
  it("updates the car and agency averages when a renter reviews", async () => {
    const { owner, renter, car, booking } = await completedRental();
    await agent()
      .post("/api/reviews")
      .set(renter.auth)
      .send({ bookingId: booking.id, rating: 4, text: "Très bien dans l'ensemble, rien à signaler." });

    const updatedCar = await db.car.findUnique({ where: { id: car.id } });
    const updatedAgency = await db.agency.findUnique({ where: { id: owner.agencyId! } });

    expect(updatedCar!.rating).toBe(4);
    expect(updatedCar!.reviewsCount).toBe(1);
    expect(updatedAgency!.rating).toBe(4);
    expect(updatedAgency!.totalReviews).toBe(1);
  });

  it("updates the renter's own rating when the agency reviews them", async () => {
    const { owner, renter, booking } = await completedRental();
    await agent()
      .post("/api/reviews")
      .set(owner.auth)
      .send({ bookingId: booking.id, rating: 5, text: "Excellent locataire, communication parfaite." });

    const updated = await db.user.findUnique({ where: { id: renter.id } });
    expect(updated!.ratingAvg).toBe(5);
    expect(updated!.ratingCount).toBe(1);
  });

  it("averages across several reviews of the same car", async () => {
    const owner = await createActor("agency");
    const car = await publishedCar(owner.agencyId!);

    for (const rating of [5, 4, 3]) {
      const renter = await verifiedRenter();
      const endDate = new Date(Date.now() - 2 * 86_400_000);
      const booking = await db.booking.create({
        data: {
          carId: car.id,
          renterId: renter.id,
          agencyId: owner.agencyId!,
          startDate: new Date(endDate.getTime() - 86_400_000),
          endDate,
          pricePerDay: 400,
          totalPrice: 480,
          status: "completed",
          paymentMethod: "card",
          paymentStatus: "payout_released",
          reservedDays: [],
        },
      });
      await agent()
        .post("/api/reviews")
        .set(renter.auth)
        .send({ bookingId: booking.id, rating, text: "Avis détaillé sur cette location." });
    }

    const updated = await db.car.findUnique({ where: { id: car.id } });
    expect(updated!.rating).toBe(4);
    expect(updated!.reviewsCount).toBe(3);
  });

  it("keeps the agency's own reviews of renters out of the car's rating", async () => {
    const { owner, car, booking } = await completedRental();
    await agent()
      .post("/api/reviews")
      .set(owner.auth)
      .send({ bookingId: booking.id, rating: 1, text: "Locataire difficile, retard important." });

    const updated = await db.car.findUnique({ where: { id: car.id } });
    expect(updated!.reviewsCount).toBe(0);
    expect(updated!.rating).toBe(0);
  });
});

describe("GET /api/reviews", () => {
  it("is public — a prospective renter reads reviews before signing up", async () => {
    const { renter, car, booking } = await completedRental();
    await agent().post("/api/reviews").set(renter.auth).send({ bookingId: booking.id, ...REVIEW });

    const res = await agent().get(`/api/reviews?carId=${car.id}`);

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].authorName).toBeTruthy();
  });

  it("returns an average and a full histogram", async () => {
    const { renter, car, booking } = await completedRental();
    await agent()
      .post("/api/reviews")
      .set(renter.auth)
      .send({ bookingId: booking.id, rating: 4, text: "Bon rapport qualité-prix pour ce trajet." });

    const res = await agent().get(`/api/reviews?carId=${car.id}`);

    expect(res.body.summary.average).toBe(4);
    expect(res.body.summary.count).toBe(1);
    expect(res.body.summary.histogram).toEqual({ 1: 0, 2: 0, 3: 0, 4: 1, 5: 0 });
  });

  it("filters by direction so a profile shows only the relevant side", async () => {
    const { owner, renter, booking } = await completedRental();
    await agent().post("/api/reviews").set(renter.auth).send({ bookingId: booking.id, ...REVIEW });
    await agent()
      .post("/api/reviews")
      .set(owner.auth)
      .send({ bookingId: booking.id, rating: 4, text: "Locataire sérieux et ponctuel." });

    const aboutAgency = await agent().get("/api/reviews?direction=renter_to_agency");
    const aboutRenter = await agent().get(`/api/reviews?userId=${renter.id}`);

    expect(aboutAgency.body.items).toHaveLength(1);
    expect(aboutRenter.body.items).toHaveLength(1);
    expect(aboutRenter.body.items[0].direction).toBe("agency_to_renter");
  });

  it("filters by minimum rating and sorts", async () => {
    const owner = await createActor("agency");
    const car = await publishedCar(owner.agencyId!);

    for (const rating of [5, 2]) {
      const renter = await verifiedRenter();
      const endDate = new Date(Date.now() - 86_400_000);
      const booking = await db.booking.create({
        data: {
          carId: car.id,
          renterId: renter.id,
          agencyId: owner.agencyId!,
          startDate: new Date(endDate.getTime() - 86_400_000),
          endDate,
          pricePerDay: 400,
          totalPrice: 480,
          status: "completed",
          paymentMethod: "card",
          paymentStatus: "payout_released",
          reservedDays: [],
        },
      });
      await agent()
        .post("/api/reviews")
        .set(renter.auth)
        .send({ bookingId: booking.id, rating, text: "Retour détaillé sur cette location." });
    }

    expect((await agent().get(`/api/reviews?carId=${car.id}&minRating=4`)).body.items).toHaveLength(1);

    const sorted = await agent().get(`/api/reviews?carId=${car.id}&sort=rating_desc`);
    expect(sorted.body.items.map((r: { rating: number }) => r.rating)).toEqual([5, 2]);
  });
});

describe("replies", () => {
  async function reviewedRental() {
    const { owner, renter, booking } = await completedRental();
    const res = await agent()
      .post("/api/reviews")
      .set(renter.auth)
      .send({ bookingId: booking.id, ...REVIEW });
    return { owner, renter, booking, review: res.body };
  }

  it("lets the agency answer a renter's review once", async () => {
    const { owner, review } = await reviewedRental();

    const res = await agent()
      .post(`/api/reviews/${review.id}/reply`)
      .set(owner.auth)
      .send({ reply: "Merci beaucoup, au plaisir de vous revoir !" });

    expect(res.status).toBe(200);
    expect(res.body.reply).toContain("Merci");
    expect(res.body.repliedAt).toBeTruthy();
  });

  it("refuses a second reply", async () => {
    const { owner, review } = await reviewedRental();
    await agent().post(`/api/reviews/${review.id}/reply`).set(owner.auth).send({ reply: "Merci !" });

    const again = await agent()
      .post(`/api/reviews/${review.id}/reply`)
      .set(owner.auth)
      .send({ reply: "En fait, non." });

    expect(again.status).toBe(409);
  });

  it("refuses a reply from another agency", async () => {
    const { review } = await reviewedRental();
    const intruder = await createActor("agency");

    const res = await agent()
      .post(`/api/reviews/${review.id}/reply`)
      .set(intruder.auth)
      .send({ reply: "Bonjour." });

    expect(res.status).toBe(403);
  });

  it("refuses a reply from the renter who wrote it", async () => {
    const { renter, review } = await reviewedRental();

    const res = await agent()
      .post(`/api/reviews/${review.id}/reply`)
      .set(renter.auth)
      .send({ reply: "Je précise…" });

    expect(res.status).toBe(403);
  });

  it("offers no way to edit a review — only to reply to it", async () => {
    const { review } = await reviewedRental();

    for (const method of ["patch", "put", "delete"] as const) {
      const res = await agent()[method](`/api/reviews/${review.id}`);
      expect(res.status, method).toBe(404);
    }
  });
});

describe("GET /api/reviews/pending", () => {
  it("lists rentals the caller still owes a review on", async () => {
    const { renter, booking } = await completedRental();

    const res = await agent().get("/api/reviews/pending").set(renter.auth);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].bookingId).toBe(booking.id);
  });

  it("drops a rental once it has been reviewed", async () => {
    const { renter, booking } = await completedRental();
    await agent().post("/api/reviews").set(renter.auth).send({ bookingId: booking.id, ...REVIEW });

    expect((await agent().get("/api/reviews/pending").set(renter.auth)).body).toHaveLength(0);
  });

  it("tracks each side separately", async () => {
    const { owner, renter, booking } = await completedRental();
    await agent().post("/api/reviews").set(renter.auth).send({ bookingId: booking.id, ...REVIEW });

    // The renter is done; the agency still owes its own review.
    expect((await agent().get("/api/reviews/pending").set(renter.auth)).body).toHaveLength(0);
    expect((await agent().get("/api/reviews/pending").set(owner.auth)).body).toHaveLength(1);
  });

  it("excludes rentals that never happened", async () => {
    const { renter } = await completedRental("cancelled");
    expect((await agent().get("/api/reviews/pending").set(renter.auth)).body).toHaveLength(0);
  });
});
