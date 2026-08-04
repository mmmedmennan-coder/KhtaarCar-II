import { describe, expect, it } from "vitest";
import { agent, createActor, createCar, db, type TestActor } from "../support/api";

// Set by tests/support/integration-setup.ts, before `lib/env` is parsed.
const CRON_SECRET = process.env.CRON_SECRET!;

/** A published, bookable car. */
async function publishedCar(agencyId: string) {
  const car = await createCar(agencyId);
  return db.car.update({
    where: { id: car.id },
    data: { status: "published", docStatus: "verified" },
  });
}

async function bookingRenter(): Promise<TestActor> {
  const renter = await createActor("renter");
  await db.user.update({
    where: { id: renter.id },
    data: { docStatus: "verified", emailVerifiedAt: new Date(), status: "verified" },
  });
  return renter;
}

function hoursAgo(h: number): Date {
  return new Date(Date.now() - h * 3_600_000);
}

/**
 * A card booking already in escrow, with a pickup date in the past — the
 * shape money is actually held in. Written directly because the booking API
 * (rightly) refuses to create a rental that started yesterday.
 */
async function escrowedBooking(options: { pickupHoursAgo?: number; totalPrice?: number } = {}) {
  const owner = await createActor("agency");
  const renter = await bookingRenter();
  const car = await publishedCar(owner.agencyId!);
  const startDate = hoursAgo(options.pickupHoursAgo ?? 2);

  const booking = await db.booking.create({
    data: {
      carId: car.id,
      renterId: renter.id,
      agencyId: owner.agencyId!,
      startDate,
      endDate: new Date(startDate.getTime() + 3 * 86_400_000),
      pricePerDay: 400,
      totalPrice: options.totalPrice ?? 1440,
      status: "approved",
      paymentMethod: "card",
      paymentStatus: "held_escrow",
      escrowReleaseTime: new Date(startDate.getTime() + 24 * 3_600_000),
      reservedDays: [],
    },
  });

  return { owner, renter, car, booking };
}

describe("POST /api/escrow/confirm-pickup", () => {
  it("lets the renter confirm and moves the booking to picked up", async () => {
    const { renter, booking } = await escrowedBooking();

    const res = await agent()
      .post("/api/escrow/confirm-pickup")
      .set(renter.auth)
      .send({ bookingId: booking.id });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("vehicle_picked_up");

    const stored = await db.booking.findUnique({ where: { id: booking.id } });
    expect(stored!.pickupConfirmedAt).not.toBeNull();
  });

  it("refuses confirmation from the agency", async () => {
    const { owner, booking } = await escrowedBooking();

    const res = await agent()
      .post("/api/escrow/confirm-pickup")
      .set(owner.auth)
      .send({ bookingId: booking.id });

    expect(res.status).toBe(403);
  });

  it("refuses before the rental has started", async () => {
    const { renter, booking } = await escrowedBooking();
    await db.booking.update({
      where: { id: booking.id },
      data: { startDate: new Date(Date.now() + 86_400_000) },
    });

    const res = await agent()
      .post("/api/escrow/confirm-pickup")
      .set(renter.auth)
      .send({ bookingId: booking.id });

    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/pas encore commencé/i);
  });

  it("refuses a second confirmation", async () => {
    const { renter, booking } = await escrowedBooking();
    await agent().post("/api/escrow/confirm-pickup").set(renter.auth).send({ bookingId: booking.id });

    const again = await agent()
      .post("/api/escrow/confirm-pickup")
      .set(renter.auth)
      .send({ bookingId: booking.id });

    expect(again.status).toBe(409);
  });

  it("notifies the agency", async () => {
    const { owner, renter, booking } = await escrowedBooking();
    await agent().post("/api/escrow/confirm-pickup").set(renter.auth).send({ bookingId: booking.id });

    const notifications = await db.notification.findMany({ where: { userId: owner.id } });
    expect(notifications.some((n) => /récupéré/i.test(n.title))).toBe(true);
  });
});

describe("POST /api/escrow/release", () => {
  it("pays the agency net of commission once pickup is confirmed", async () => {
    const { owner, renter, booking } = await escrowedBooking({ totalPrice: 1000 });
    await agent().post("/api/escrow/confirm-pickup").set(renter.auth).send({ bookingId: booking.id });

    const res = await agent()
      .post("/api/escrow/release")
      .set(owner.auth)
      .send({ bookingId: booking.id });

    expect(res.status).toBe(200);
    expect(res.body.booking.status).toBe("payout_released");
    expect(res.body.payout).toMatchObject({
      grossAmount: 1000,
      commissionPct: 12,
      commissionAmount: 120,
      netAmount: 880,
      status: "released",
      autoReleased: false,
    });
  });

  it("refuses to release before the timer expires without a confirmation", async () => {
    const { owner, booking } = await escrowedBooking({ pickupHoursAgo: 2 });

    const res = await agent()
      .post("/api/escrow/release")
      .set(owner.auth)
      .send({ bookingId: booking.id });

    expect(res.status).toBe(409);
    expect(res.body.message).toContain("24 h");
    expect(await db.payout.count()).toBe(0);
  });

  it("releases once 24 h have passed even without confirmation", async () => {
    const { owner, booking } = await escrowedBooking({ pickupHoursAgo: 30 });

    const res = await agent()
      .post("/api/escrow/release")
      .set(owner.auth)
      .send({ bookingId: booking.id });

    expect(res.status).toBe(200);
    expect(res.body.payout.status).toBe("released");
  });

  it("stops one agency from releasing another's funds", async () => {
    const { booking } = await escrowedBooking({ pickupHoursAgo: 30 });
    const intruder = await createActor("agency");

    const res = await agent()
      .post("/api/escrow/release")
      .set(intruder.auth)
      .send({ bookingId: booking.id });

    expect(res.status).toBe(403);
    expect(await db.payout.count()).toBe(0);
  });

  it("refuses a renter trying to release funds", async () => {
    const { renter, booking } = await escrowedBooking({ pickupHoursAgo: 30 });

    const res = await agent()
      .post("/api/escrow/release")
      .set(renter.auth)
      .send({ bookingId: booking.id });

    expect(res.status).toBe(403);
  });

  it("never pays twice for the same booking", async () => {
    const { owner, booking } = await escrowedBooking({ pickupHoursAgo: 30 });
    await agent().post("/api/escrow/release").set(owner.auth).send({ bookingId: booking.id });

    const again = await agent()
      .post("/api/escrow/release")
      .set(owner.auth)
      .send({ bookingId: booking.id });

    expect(again.status).toBe(409);
    expect(await db.payout.count()).toBe(1);
  });

  it("refuses to release a cancelled booking", async () => {
    const { owner, booking } = await escrowedBooking({ pickupHoursAgo: 30 });
    await db.booking.update({ where: { id: booking.id }, data: { status: "cancelled" } });

    const res = await agent()
      .post("/api/escrow/release")
      .set(owner.auth)
      .send({ bookingId: booking.id });

    expect(res.status).toBe(409);
  });

  it("refuses to release a cash booking with nothing in escrow", async () => {
    const { owner, booking } = await escrowedBooking({ pickupHoursAgo: 30 });
    await db.booking.update({
      where: { id: booking.id },
      data: { paymentMethod: "cash", paymentStatus: "unpaid" },
    });

    const res = await agent()
      .post("/api/escrow/release")
      .set(owner.auth)
      .send({ bookingId: booking.id });

    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/séquestré/i);
  });

  it("lets an admin release on an agency's behalf", async () => {
    const { booking } = await escrowedBooking({ pickupHoursAgo: 30 });
    const admin = await createActor("admin");

    const res = await agent()
      .post("/api/escrow/release")
      .set(admin.auth)
      .send({ bookingId: booking.id, notes: "Litige résolu" });

    expect(res.status).toBe(200);
    expect(res.body.payout.notes).toBe("Litige résolu");
  });

  it("notifies both parties", async () => {
    const { owner, renter, booking } = await escrowedBooking({ pickupHoursAgo: 30 });
    await agent().post("/api/escrow/release").set(owner.auth).send({ bookingId: booking.id });

    const renterNotes = await db.notification.findMany({ where: { userId: renter.id } });
    const agencyNotes = await db.notification.findMany({ where: { userId: owner.id } });
    expect(renterNotes.some((n) => /Versement/i.test(n.title))).toBe(true);
    expect(agencyNotes.some((n) => /Versement/i.test(n.title))).toBe(true);
  });
});

describe("payout reversal", () => {
  async function releasedPayout() {
    const { owner, booking } = await escrowedBooking({ pickupHoursAgo: 30 });
    const res = await agent()
      .post("/api/escrow/release")
      .set(owner.auth)
      .send({ bookingId: booking.id });
    return { owner, booking, payout: res.body.payout };
  }

  it("lets an admin claw a payout back and re-hold the funds", async () => {
    const { booking, payout } = await releasedPayout();
    const admin = await createActor("admin");

    const res = await agent()
      .post(`/api/escrow/payouts/${payout.id}/reverse`)
      .set(admin.auth)
      .send({ reason: "Litige : véhicule non remis" });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("reversed");

    const stored = await db.booking.findUnique({ where: { id: booking.id } });
    expect(stored!.paymentStatus).toBe("held_escrow");
    expect(stored!.status).toBe("approved");
  });

  it("refuses reversal by the agency that was paid", async () => {
    const { owner, payout } = await releasedPayout();

    const res = await agent()
      .post(`/api/escrow/payouts/${payout.id}/reverse`)
      .set(owner.auth)
      .send({ reason: "Je préfère garder" });

    expect(res.status).toBe(403);
  });

  it("cannot reverse the same payout twice", async () => {
    const { payout } = await releasedPayout();
    const admin = await createActor("admin");
    await agent()
      .post(`/api/escrow/payouts/${payout.id}/reverse`)
      .set(admin.auth)
      .send({ reason: "Litige" });

    const again = await agent()
      .post(`/api/escrow/payouts/${payout.id}/reverse`)
      .set(admin.auth)
      .send({ reason: "Encore" });

    expect(again.status).toBe(409);
  });

  it("requires a reason", async () => {
    const { payout } = await releasedPayout();
    const admin = await createActor("admin");

    const res = await agent()
      .post(`/api/escrow/payouts/${payout.id}/reverse`)
      .set(admin.auth)
      .send({ reason: "x" });

    expect(res.status).toBe(422);
  });
});

describe("POST /api/cron/check-release", () => {
  it("rejects a call with no secret", async () => {
    const res = await agent().post("/api/cron/check-release");
    expect(res.status).toBe(401);
  });

  it("rejects a wrong secret", async () => {
    const res = await agent().post("/api/cron/check-release").set("x-cron-secret", "nope");
    expect(res.status).toBe(401);
  });

  it("rejects an admin JWT — this endpoint is for the scheduler, not a person", async () => {
    const admin = await createActor("admin");
    const res = await agent().post("/api/cron/check-release").set(admin.auth);
    expect(res.status).toBe(401);
  });

  it("releases every hold whose timer has expired", async () => {
    await escrowedBooking({ pickupHoursAgo: 30 });
    await escrowedBooking({ pickupHoursAgo: 48 });

    const res = await agent().post("/api/cron/check-release").set("x-cron-secret", CRON_SECRET);

    expect(res.status).toBe(200);
    expect(res.body.released).toBe(2);
    expect(await db.payout.count({ where: { status: "released", autoReleased: true } })).toBe(2);
  });

  it("leaves holds whose timer has not expired alone", async () => {
    await escrowedBooking({ pickupHoursAgo: 2 });

    const res = await agent().post("/api/cron/check-release").set("x-cron-secret", CRON_SECRET);

    expect(res.body.released).toBe(0);
    expect(await db.payout.count()).toBe(0);
  });

  it("is idempotent — a second run pays nobody twice", async () => {
    await escrowedBooking({ pickupHoursAgo: 30 });

    await agent().post("/api/cron/check-release").set("x-cron-secret", CRON_SECRET);
    const second = await agent().post("/api/cron/check-release").set("x-cron-secret", CRON_SECRET);

    expect(second.body.released).toBe(0);
    expect(await db.payout.count()).toBe(1);
  });

  it("does not touch cancelled bookings", async () => {
    const { booking } = await escrowedBooking({ pickupHoursAgo: 30 });
    await db.booking.update({ where: { id: booking.id }, data: { status: "cancelled" } });

    const res = await agent().post("/api/cron/check-release").set("x-cron-secret", CRON_SECRET);
    expect(res.body.released).toBe(0);
  });
});

describe("agency earnings", () => {
  it("separates money still held from money actually paid", async () => {
    const { owner, booking } = await escrowedBooking({ pickupHoursAgo: 30, totalPrice: 1000 });
    await agent().post("/api/escrow/release").set(owner.auth).send({ bookingId: booking.id });

    const res = await agent().get("/api/payouts/earnings").set(owner.auth);

    expect(res.status).toBe(200);
    expect(res.body.releasedNet).toBe(880);
    expect(res.body.pendingNet).toBe(0);
    expect(res.body.commissionPct).toBe(12);
  });

  it("lists an agency's own payouts only", async () => {
    const { owner, booking } = await escrowedBooking({ pickupHoursAgo: 30 });
    await agent().post("/api/escrow/release").set(owner.auth).send({ bookingId: booking.id });
    const other = await createActor("agency");

    expect((await agent().get("/api/payouts").set(owner.auth)).body.items).toHaveLength(1);
    expect((await agent().get("/api/payouts").set(other.auth)).body.items).toHaveLength(0);
  });

  it("refuses a renter access to payout listings", async () => {
    const renter = await bookingRenter();
    expect((await agent().get("/api/payouts").set(renter.auth)).status).toBe(403);
  });
});

describe("GET /api/escrow/bookings/:id/payout", () => {
  it("hides the commission split from the renter", async () => {
    const { owner, renter, booking } = await escrowedBooking({ pickupHoursAgo: 30, totalPrice: 1000 });
    await agent().post("/api/escrow/release").set(owner.auth).send({ bookingId: booking.id });

    const asRenter = await agent().get(`/api/escrow/bookings/${booking.id}/payout`).set(renter.auth);
    expect(asRenter.status).toBe(200);
    expect(asRenter.body.grossAmount).toBe(1000);
    // The renter sees what they paid, not how the platform split it.
    expect(asRenter.body.commissionAmount).toBe(0);
    expect(asRenter.body.netAmount).toBe(1000);

    const asAgency = await agent().get(`/api/escrow/bookings/${booking.id}/payout`).set(owner.auth);
    expect(asAgency.body.commissionAmount).toBe(120);
    expect(asAgency.body.netAmount).toBe(880);
  });

  it("returns 204 before any payout exists", async () => {
    const { renter, booking } = await escrowedBooking();
    const res = await agent().get(`/api/escrow/bookings/${booking.id}/payout`).set(renter.auth);
    expect(res.status).toBe(204);
  });

  it("404s for someone not party to the booking", async () => {
    const { booking } = await escrowedBooking();
    const stranger = await bookingRenter();

    const res = await agent().get(`/api/escrow/bookings/${booking.id}/payout`).set(stranger.auth);
    expect(res.status).toBe(404);
  });
});
