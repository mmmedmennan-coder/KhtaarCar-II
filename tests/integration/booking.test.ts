import { describe, expect, it } from "vitest";
import { agent, createActor, createCar, daysFromNow, db, type TestActor } from "../support/api";

/**
 * Publishes a car with verified documents, ready to be booked.
 * Goes through Prisma rather than the API because the fleet flow already has
 * its own coverage — these specs are about what happens *after* publication.
 */
async function publishedCar(
  agencyId: string,
  overrides: Parameters<typeof createCar>[1] & {
    bookingFlow?: "instant" | "manual";
    deliveryAvailable?: boolean;
    minRentalDays?: number;
    maxRentalDays?: number;
    cancellationRefundPct?: number;
    cancellationCutoffHours?: number;
  } = {}
) {
  const car = await createCar(agencyId, overrides);
  return db.car.update({
    where: { id: car.id },
    data: {
      status: "published",
      docStatus: "verified",
      ...(overrides.bookingFlow ? { bookingFlow: overrides.bookingFlow } : {}),
      ...(overrides.deliveryAvailable !== undefined
        ? { deliveryAvailable: overrides.deliveryAvailable }
        : {}),
      ...(overrides.minRentalDays !== undefined ? { minRentalDays: overrides.minRentalDays } : {}),
      ...(overrides.maxRentalDays !== undefined ? { maxRentalDays: overrides.maxRentalDays } : {}),
      ...(overrides.cancellationRefundPct !== undefined
        ? { cancellationRefundPct: overrides.cancellationRefundPct }
        : {}),
      ...(overrides.cancellationCutoffHours !== undefined
        ? { cancellationCutoffHours: overrides.cancellationCutoffHours }
        : {}),
    },
  });
}

/** A renter who has passed KYC and may therefore book. */
async function bookingRenter(): Promise<TestActor> {
  const renter = await createActor("renter");
  await db.user.update({
    where: { id: renter.id },
    data: { docStatus: "verified", emailVerifiedAt: new Date(), status: "verified" },
  });
  return renter;
}

async function scenario(carOverrides: Parameters<typeof publishedCar>[1] = {}) {
  const owner = await createActor("agency");
  const renter = await bookingRenter();
  const car = await publishedCar(owner.agencyId!, carOverrides);
  return { owner, renter, car };
}

const BOOK = { paymentMethod: "card" as const };

describe("POST /api/bookings", () => {
  it("creates a booking priced entirely by the server", async () => {
    const { renter, car } = await scenario();

    const res = await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({ carId: car.id, startDate: daysFromNow(10), endDate: daysFromNow(13), ...BOOK });

    expect(res.status).toBe(201);
    expect(res.body.pricePerDay).toBe(car.basePrice);
    expect(res.body.breakdown.days).toBe(3);
    expect(res.body.totalPrice).toBeGreaterThan(0);
  });

  it("ignores any price the client tries to dictate", async () => {
    const { renter, car } = await scenario();

    const res = await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({
        carId: car.id,
        startDate: daysFromNow(10),
        endDate: daysFromNow(12),
        pricePerDay: 1,
        totalPrice: 1,
        ...BOOK,
      });

    expect(res.status).toBe(201);
    expect(res.body.pricePerDay).toBe(car.basePrice);
    expect(res.body.totalPrice).toBeGreaterThan(100);
  });

  it("confirms instantly on an instant-booking vehicle paid by card", async () => {
    const { renter, car } = await scenario({ bookingFlow: "instant" });

    const res = await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({ carId: car.id, startDate: daysFromNow(5), endDate: daysFromNow(7), ...BOOK });

    expect(res.body.status).toBe("paid_reserved");
    expect(res.body.paymentStatus).toBe("held_escrow");
    expect(res.body.approvedAt).toBeTruthy();
  });

  it("leaves a manual-booking vehicle pending until the agency acts", async () => {
    const { renter, car } = await scenario({ bookingFlow: "manual" });

    const res = await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({ carId: car.id, startDate: daysFromNow(5), endDate: daysFromNow(7), ...BOOK });

    expect(res.body.status).toBe("pending");
    expect(res.body.approvedAt).toBeUndefined();
  });

  it("holds nothing in escrow for a cash booking", async () => {
    const { renter, car } = await scenario({ bookingFlow: "instant" });

    const res = await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({ carId: car.id, startDate: daysFromNow(5), endDate: daysFromNow(7), paymentMethod: "cash" });

    expect(res.body.status).toBe("approved");
    expect(res.body.paymentStatus).toBe("unpaid");
  });

  it("blocks the reserved days on the car's calendar", async () => {
    const { renter, car } = await scenario();

    const res = await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({ carId: car.id, startDate: daysFromNow(10), endDate: daysFromNow(12), ...BOOK });

    const updated = await db.car.findUnique({ where: { id: car.id } });
    expect(updated!.blockedDates).toHaveLength(2);
    expect(res.body.status).toBeDefined();
  });

  it("refuses dates another booking already holds", async () => {
    const { renter, car } = await scenario();
    const other = await bookingRenter();

    const first = await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({ carId: car.id, startDate: daysFromNow(10), endDate: daysFromNow(13), ...BOOK });
    expect(first.status).toBe(201);

    const clash = await agent()
      .post("/api/bookings")
      .set(other.auth)
      .send({ carId: car.id, startDate: daysFromNow(12), endDate: daysFromNow(15), ...BOOK });

    expect(clash.status).toBe(409);
    expect(clash.body.message).toMatch(/plus disponibles/i);
  });

  it("lets the day a car is returned be booked by the next renter", async () => {
    const { renter, car } = await scenario();
    const other = await bookingRenter();

    await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({ carId: car.id, startDate: daysFromNow(10), endDate: daysFromNow(12), ...BOOK });

    // Day 12 is the return day, so it is free for the next rental.
    const next = await agent()
      .post("/api/bookings")
      .set(other.auth)
      .send({ carId: car.id, startDate: daysFromNow(12), endDate: daysFromNow(14), ...BOOK });

    expect(next.status).toBe(201);
  });

  it("only lets one of two racing renters take the same week", async () => {
    const { renter, car } = await scenario();
    const rival = await bookingRenter();

    const window = { carId: car.id, startDate: daysFromNow(20), endDate: daysFromNow(27), ...BOOK };
    const [a, b] = await Promise.all([
      agent().post("/api/bookings").set(renter.auth).send(window),
      agent().post("/api/bookings").set(rival.auth).send(window),
    ]);

    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([201, 409]);
    expect(await db.booking.count({ where: { status: { not: "cancelled" } } })).toBe(1);
  });

  it("refuses a renter who has not confirmed a contact channel", async () => {
    const owner = await createActor("agency");
    const car = await publishedCar(owner.agencyId!);
    const unconfirmed = await createActor("renter"); // no e-mail/phone confirmation

    const res = await agent()
      .post("/api/bookings")
      .set(unconfirmed.auth)
      .send({ carId: car.id, startDate: daysFromNow(5), endDate: daysFromNow(7), ...BOOK });

    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/e-mail|téléphone/i);
  });

  it("refuses a renter whose KYC documents are not yet approved", async () => {
    const owner = await createActor("agency");
    const car = await publishedCar(owner.agencyId!);
    const pendingKyc = await createActor("renter");
    // Contact confirmed, documents still under review — the next gate along.
    await db.user.update({
      where: { id: pendingKyc.id },
      data: { emailVerifiedAt: new Date(), docStatus: "pending" },
    });

    const res = await agent()
      .post("/api/bookings")
      .set(pendingKyc.auth)
      .send({ carId: car.id, startDate: daysFromNow(5), endDate: daysFromNow(7), ...BOOK });

    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/documents/i);
  });

  it("refuses an agency booking its own vehicle", async () => {
    const { owner, car } = await scenario();
    await db.user.update({ where: { id: owner.id }, data: { docStatus: "verified" } });

    const res = await agent()
      .post("/api/bookings")
      .set(owner.auth)
      .send({ carId: car.id, startDate: daysFromNow(5), endDate: daysFromNow(7), ...BOOK });

    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/propre agence/i);
  });

  it("rejects a start date in the past", async () => {
    const { renter, car } = await scenario();

    const res = await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({ carId: car.id, startDate: daysFromNow(-2), endDate: daysFromNow(3), ...BOOK });

    expect(res.status).toBe(422);
    expect(res.body.details).toHaveProperty("startDate");
  });

  it("rejects an inverted date range", async () => {
    const { renter, car } = await scenario();

    const res = await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({ carId: car.id, startDate: daysFromNow(10), endDate: daysFromNow(5), ...BOOK });

    expect(res.status).toBe(422);
  });

  it("enforces the vehicle's minimum and maximum rental length", async () => {
    const { renter, car } = await scenario({ minRentalDays: 3, maxRentalDays: 10 });

    const tooShort = await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({ carId: car.id, startDate: daysFromNow(5), endDate: daysFromNow(6), ...BOOK });
    expect(tooShort.status).toBe(422);

    const tooLong = await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({ carId: car.id, startDate: daysFromNow(5), endDate: daysFromNow(20), ...BOOK });
    expect(tooLong.status).toBe(422);
  });

  it("requires an address when delivery is requested", async () => {
    const { renter, car } = await scenario({ deliveryAvailable: true });

    const res = await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({
        carId: car.id,
        startDate: daysFromNow(5),
        endDate: daysFromNow(7),
        deliveryRequested: true,
        ...BOOK,
      });

    expect(res.status).toBe(422);
    expect(res.body.details).toHaveProperty("deliveryAddress");
  });

  it("charges the delivery fee when delivery is taken", async () => {
    const { renter, car } = await scenario({ deliveryAvailable: true });

    const withDelivery = await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({
        carId: car.id,
        startDate: daysFromNow(5),
        endDate: daysFromNow(7),
        deliveryRequested: true,
        deliveryAddress: "12 rue Hassan II, Casablanca",
        ...BOOK,
      });

    expect(withDelivery.status).toBe(201);
    expect(withDelivery.body.breakdown.deliveryFee).toBe(car.deliveryFee);
    expect(withDelivery.body.deliveryAddress).toContain("Hassan II");
  });

  it("refuses delivery on a vehicle that doesn't offer it", async () => {
    const { renter, car } = await scenario({ deliveryAvailable: false });

    const res = await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({
        carId: car.id,
        startDate: daysFromNow(5),
        endDate: daysFromNow(7),
        deliveryRequested: true,
        deliveryAddress: "12 rue Hassan II, Casablanca",
        ...BOOK,
      });

    expect(res.status).toBe(422);
  });

  it("404s for a draft vehicle", async () => {
    const owner = await createActor("agency");
    const renter = await bookingRenter();
    const car = await createCar(owner.agencyId!); // stays draft

    const res = await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({ carId: car.id, startDate: daysFromNow(5), endDate: daysFromNow(7), ...BOOK });

    expect(res.status).toBe(404);
  });

  it("401s without a token", async () => {
    const { car } = await scenario();
    const res = await agent()
      .post("/api/bookings")
      .send({ carId: car.id, startDate: daysFromNow(5), endDate: daysFromNow(7), ...BOOK });

    expect(res.status).toBe(401);
  });
});

describe("negotiated bookings", () => {
  async function acceptedNegotiation(carId: string, renterId: string, price: number) {
    return db.negotiation.create({
      data: {
        carId,
        renterId,
        agencyId: (await db.car.findUniqueOrThrow({ where: { id: carId } })).agencyId,
        initialPrice: 400,
        offeredPrice: price,
        currentOfferBy: "agency",
        status: "accepted",
        history: [],
      },
    });
  }

  it("books at the agreed price rather than the list price", async () => {
    const { renter, car } = await scenario();
    const negotiation = await acceptedNegotiation(car.id, renter.id, 350);

    const res = await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({
        carId: car.id,
        startDate: daysFromNow(5),
        endDate: daysFromNow(8),
        negotiationId: negotiation.id,
        ...BOOK,
      });

    expect(res.status).toBe(201);
    expect(res.body.pricePerDay).toBe(350);
  });

  it("consumes the negotiation so the discount cannot be reused", async () => {
    const { renter, car } = await scenario();
    const negotiation = await acceptedNegotiation(car.id, renter.id, 350);

    await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({
        carId: car.id,
        startDate: daysFromNow(5),
        endDate: daysFromNow(8),
        negotiationId: negotiation.id,
        ...BOOK,
      });

    const replay = await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({
        carId: car.id,
        startDate: daysFromNow(20),
        endDate: daysFromNow(23),
        negotiationId: negotiation.id,
        ...BOOK,
      });

    expect(replay.status).toBe(409);
  });

  it("refuses a negotiation belonging to someone else", async () => {
    const { renter, car } = await scenario();
    const stranger = await bookingRenter();
    const negotiation = await acceptedNegotiation(car.id, stranger.id, 300);

    const res = await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({
        carId: car.id,
        startDate: daysFromNow(5),
        endDate: daysFromNow(8),
        negotiationId: negotiation.id,
        ...BOOK,
      });

    expect(res.status).toBe(403);
  });

  it("refuses a negotiation that was never accepted", async () => {
    const { renter, car } = await scenario();
    const negotiation = await db.negotiation.create({
      data: {
        carId: car.id,
        renterId: renter.id,
        agencyId: car.agencyId,
        initialPrice: 400,
        offeredPrice: 300,
        currentOfferBy: "renter",
        status: "open",
        history: [],
      },
    });

    const res = await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({
        carId: car.id,
        startDate: daysFromNow(5),
        endDate: daysFromNow(8),
        negotiationId: negotiation.id,
        ...BOOK,
      });

    expect(res.status).toBe(409);
  });

  it("refuses a negotiated price below the agency's floor", async () => {
    const { renter, car } = await scenario(); // minPrice 300
    const negotiation = await acceptedNegotiation(car.id, renter.id, 100);

    const res = await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({
        carId: car.id,
        startDate: daysFromNow(5),
        endDate: daysFromNow(8),
        negotiationId: negotiation.id,
        ...BOOK,
      });

    expect(res.status).toBe(409);
  });

  it("refuses a negotiation attached to a different vehicle", async () => {
    const { renter, car, owner } = await scenario();
    const otherCar = await publishedCar(owner.agencyId!, { city: "Rabat" });
    const negotiation = await acceptedNegotiation(otherCar.id, renter.id, 350);

    const res = await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({
        carId: car.id,
        startDate: daysFromNow(5),
        endDate: daysFromNow(8),
        negotiationId: negotiation.id,
        ...BOOK,
      });

    expect(res.status).toBe(422);
  });
});

describe("approval flow", () => {
  async function pendingBooking() {
    const { owner, renter, car } = await scenario({ bookingFlow: "manual" });
    const res = await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({ carId: car.id, startDate: daysFromNow(10), endDate: daysFromNow(13), ...BOOK });
    return { owner, renter, car, booking: res.body };
  }

  it("lets the owning agency approve a request", async () => {
    const { owner, booking } = await pendingBooking();

    const res = await agent().post(`/api/bookings/${booking.id}/approve`).set(owner.auth);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("paid_reserved");
    expect(res.body.approvedAt).toBeTruthy();
  });

  it("refuses approval from another agency", async () => {
    const { booking } = await pendingBooking();
    const intruder = await createActor("agency");

    expect((await agent().post(`/api/bookings/${booking.id}/approve`).set(intruder.auth)).status).toBe(403);
  });

  it("refuses approval from the renter", async () => {
    const { renter, booking } = await pendingBooking();
    expect((await agent().post(`/api/bookings/${booking.id}/approve`).set(renter.auth)).status).toBe(403);
  });

  it("cannot approve twice", async () => {
    const { owner, booking } = await pendingBooking();
    await agent().post(`/api/bookings/${booking.id}/approve`).set(owner.auth);

    const again = await agent().post(`/api/bookings/${booking.id}/approve`).set(owner.auth);
    expect(again.status).toBe(409);
  });

  it("rejects with a reason and frees the dates again", async () => {
    const { owner, car, booking } = await pendingBooking();

    const res = await agent()
      .post(`/api/bookings/${booking.id}/reject`)
      .set(owner.auth)
      .send({ reason: "Véhicule en réparation" });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("rejected");
    expect(res.body.rejectionReason).toBe("Véhicule en réparation");

    const updatedCar = await db.car.findUnique({ where: { id: car.id } });
    expect(updatedCar!.blockedDates).toEqual([]);
  });

  it("refunds an escrowed payment in full on rejection", async () => {
    const { owner, booking } = await pendingBooking();
    await db.booking.update({ where: { id: booking.id }, data: { paymentStatus: "held_escrow" } });

    const res = await agent()
      .post(`/api/bookings/${booking.id}/reject`)
      .set(owner.auth)
      .send({ reason: "Indisponible" });

    expect(res.body.paymentStatus).toBe("refunded");
    expect(res.body.refundAmount).toBe(booking.totalPrice);
  });

  it("requires a reason to reject", async () => {
    const { owner, booking } = await pendingBooking();

    const res = await agent()
      .post(`/api/bookings/${booking.id}/reject`)
      .set(owner.auth)
      .send({ reason: "x" });

    expect(res.status).toBe(422);
  });
});

describe("cancellation", () => {
  async function activeBooking(carOverrides: Parameters<typeof publishedCar>[1] = {}, daysOut = 30) {
    const { owner, renter, car } = await scenario({ bookingFlow: "instant", ...carOverrides });
    const res = await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({ carId: car.id, startDate: daysFromNow(daysOut), endDate: daysFromNow(daysOut + 3), ...BOOK });
    return { owner, renter, car, booking: res.body };
  }

  it("refunds in full when cancelling well ahead of pickup", async () => {
    const { renter, booking } = await activeBooking({}, 30);

    const res = await agent()
      .post(`/api/bookings/${booking.id}/cancel`)
      .set(renter.auth)
      .send({ reason: "Changement de programme" });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("cancelled");
    expect(res.body.refundAmount).toBe(booking.totalPrice);
    expect(res.body.paymentStatus).toBe("refunded");
  });

  it("applies the agency's percentage inside the 7-day window", async () => {
    const { renter, booking } = await activeBooking({ cancellationRefundPct: 40 }, 3);

    const res = await agent()
      .post(`/api/bookings/${booking.id}/cancel`)
      .set(renter.auth)
      .send({ reason: "Imprévu" });

    expect(res.body.refundAmount).toBe(Math.round(booking.totalPrice * 0.4));
  });

  it("refunds nothing inside the cutoff", async () => {
    const { renter, booking } = await activeBooking({ cancellationCutoffHours: 48 }, 1);

    const res = await agent()
      .post(`/api/bookings/${booking.id}/cancel`)
      .set(renter.auth)
      .send({ reason: "Trop tard" });

    expect(res.body.refundAmount).toBe(0);
    expect(res.body.paymentStatus).toBe("held_escrow");
  });

  it("frees the reserved days so someone else can book them", async () => {
    const { renter, car, booking } = await activeBooking();
    const other = await bookingRenter();

    await agent()
      .post(`/api/bookings/${booking.id}/cancel`)
      .set(renter.auth)
      .send({ reason: "Annulé" });

    const updatedCar = await db.car.findUnique({ where: { id: car.id } });
    expect(updatedCar!.blockedDates).toEqual([]);

    const rebook = await agent()
      .post("/api/bookings")
      .set(other.auth)
      .send({ carId: car.id, startDate: daysFromNow(30), endDate: daysFromNow(33), ...BOOK });
    expect(rebook.status).toBe(201);
  });

  it("refunds in full when the agency cancels, regardless of timing", async () => {
    const { owner, booking } = await activeBooking({ cancellationRefundPct: 0 }, 1);

    const res = await agent()
      .post(`/api/bookings/${booking.id}/cancel`)
      .set(owner.auth)
      .send({ reason: "Véhicule accidenté" });

    expect(res.body.refundAmount).toBe(booking.totalPrice);
  });

  it("refuses a cancellation from an unrelated user", async () => {
    const { booking } = await activeBooking();
    const stranger = await bookingRenter();

    const res = await agent()
      .post(`/api/bookings/${booking.id}/cancel`)
      .set(stranger.auth)
      .send({ reason: "Curieux" });

    expect(res.status).toBe(403);
  });

  it("refuses to cancel once the vehicle has been picked up", async () => {
    const { renter, booking } = await activeBooking();
    await db.booking.update({ where: { id: booking.id }, data: { status: "vehicle_picked_up" } });

    const res = await agent()
      .post(`/api/bookings/${booking.id}/cancel`)
      .set(renter.auth)
      .send({ reason: "Trop tard" });

    expect(res.status).toBe(409);
  });

  it("cannot be cancelled twice", async () => {
    const { renter, booking } = await activeBooking();
    await agent().post(`/api/bookings/${booking.id}/cancel`).set(renter.auth).send({ reason: "Une" });

    const again = await agent()
      .post(`/api/bookings/${booking.id}/cancel`)
      .set(renter.auth)
      .send({ reason: "Deux" });

    expect(again.status).toBe(409);
  });

  it("previews the refund before the renter commits", async () => {
    const { renter, booking } = await activeBooking({ cancellationRefundPct: 40 }, 3);

    const res = await agent().get(`/api/bookings/${booking.id}/refund-preview`).set(renter.auth);

    expect(res.status).toBe(200);
    expect(res.body.tier).toBe("partial");
    expect(res.body.cancellable).toBe(true);
    expect(res.body.refundAmount).toBe(Math.round(booking.totalPrice * 0.4));
  });
});

describe("GET /api/bookings", () => {
  it("shows a renter only their own bookings", async () => {
    const { renter, car } = await scenario();
    const other = await bookingRenter();

    await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({ carId: car.id, startDate: daysFromNow(10), endDate: daysFromNow(12), ...BOOK });

    expect((await agent().get("/api/bookings").set(renter.auth)).body.items).toHaveLength(1);
    expect((await agent().get("/api/bookings").set(other.auth)).body.items).toHaveLength(0);
  });

  it("shows an agency every booking against its fleet", async () => {
    const { owner, renter, car } = await scenario();
    await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({ carId: car.id, startDate: daysFromNow(10), endDate: daysFromNow(12), ...BOOK });

    const res = await agent().get("/api/bookings").set(owner.auth);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].renterName).toBeTruthy();
  });

  it("filters by status", async () => {
    const { owner, renter, car } = await scenario({ bookingFlow: "manual" });
    await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({ carId: car.id, startDate: daysFromNow(10), endDate: daysFromNow(12), ...BOOK });

    expect((await agent().get("/api/bookings?status=pending").set(owner.auth)).body.items).toHaveLength(1);
    expect((await agent().get("/api/bookings?status=completed").set(owner.auth)).body.items).toHaveLength(0);
  });

  it("paginates with a total", async () => {
    const { owner, renter, car } = await scenario();
    for (let i = 0; i < 3; i++) {
      await agent()
        .post("/api/bookings")
        .set(renter.auth)
        .send({
          carId: car.id,
          startDate: daysFromNow(10 + i * 5),
          endDate: daysFromNow(12 + i * 5),
          ...BOOK,
        });
    }

    const res = await agent().get("/api/bookings?pageSize=2&page=1").set(owner.auth);
    expect(res.body.items).toHaveLength(2);
    expect(res.body.total).toBe(3);
    expect(res.body.totalPages).toBe(2);
  });

  it("404s a booking the caller is not party to", async () => {
    const { renter, car } = await scenario();
    const stranger = await bookingRenter();

    const created = await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({ carId: car.id, startDate: daysFromNow(10), endDate: daysFromNow(12), ...BOOK });

    // 404 rather than 403: a stranger should not learn the booking exists.
    expect((await agent().get(`/api/bookings/${created.body.id}`).set(stranger.auth)).status).toBe(404);
  });
});

describe("POST /api/pricing/calculate", () => {
  it("previews the price for a vehicle without creating anything", async () => {
    const { renter, car } = await scenario();

    const res = await agent()
      .post("/api/pricing/calculate")
      .set(renter.auth)
      .send({ carId: car.id, startDate: daysFromNow(10), endDate: daysFromNow(13) });

    expect(res.status).toBe(200);
    expect(res.body.days).toBe(3);
    expect(await db.booking.count()).toBe(0);
  });

  it("matches the price the booking is actually created at", async () => {
    const { renter, car } = await scenario({ deliveryAvailable: true });
    const window = { carId: car.id, startDate: daysFromNow(10), endDate: daysFromNow(17) };

    const preview = await agent()
      .post("/api/pricing/calculate")
      .set(renter.auth)
      .send({ ...window, deliveryRequested: true });

    const booking = await agent()
      .post("/api/bookings")
      .set(renter.auth)
      .send({
        ...window,
        deliveryRequested: true,
        deliveryAddress: "12 rue Hassan II, Casablanca",
        ...BOOK,
      });

    expect(booking.body.totalPrice).toBe(preview.body.totalPrice);
  });

  it("previews the negotiated rate for the renter who negotiated it", async () => {
    const { renter, car } = await scenario();
    const negotiation = await db.negotiation.create({
      data: {
        carId: car.id,
        renterId: renter.id,
        agencyId: car.agencyId,
        initialPrice: 400,
        offeredPrice: 350,
        currentOfferBy: "agency",
        status: "accepted",
        history: [],
      },
    });

    const res = await agent()
      .post("/api/pricing/calculate")
      .set(renter.auth)
      .send({
        carId: car.id,
        startDate: daysFromNow(10),
        endDate: daysFromNow(12),
        negotiationId: negotiation.id,
      });

    expect(res.body.pricePerDay).toBe(350);
  });

  it("401s without a token", async () => {
    const { car } = await scenario();
    const res = await agent()
      .post("/api/pricing/calculate")
      .send({ carId: car.id, startDate: daysFromNow(10), endDate: daysFromNow(12) });

    expect(res.status).toBe(401);
  });
});
