import { describe, expect, it } from "vitest";
import { agent, createActor, createCar, db, type TestActor } from "../support/api";

async function publishedCar(agencyId: string, overrides: Parameters<typeof createCar>[1] = {}) {
  const car = await createCar(agencyId, overrides);
  return db.car.update({
    where: { id: car.id },
    data: { status: "published", docStatus: "verified" },
  });
}

/** A renter allowed to negotiate — contact confirmed is enough for that. */
async function negotiatingRenter(): Promise<TestActor> {
  const renter = await createActor("renter");
  await db.user.update({ where: { id: renter.id }, data: { emailVerifiedAt: new Date() } });
  return renter;
}

async function scenario() {
  const owner = await createActor("agency");
  const renter = await negotiatingRenter();
  // basePrice 400, minPrice 300 from the shared fixture.
  const car = await publishedCar(owner.agencyId!);
  return { owner, renter, car };
}

async function openNegotiation(overrides: { offeredPrice?: number } = {}) {
  const { owner, renter, car } = await scenario();
  const res = await agent()
    .post("/api/negotiations")
    .set(renter.auth)
    .send({ carId: car.id, offeredPrice: overrides.offeredPrice ?? 330 });
  expect(res.status).toBe(201);
  return { owner, renter, car, negotiation: res.body };
}

describe("POST /api/negotiations", () => {
  it("opens a thread and records the opening offer", async () => {
    const { negotiation } = await openNegotiation({ offeredPrice: 330 });

    expect(negotiation.offeredPrice).toBe(330);
    expect(negotiation.status).toBe("open");
    expect(negotiation.roundCount).toBe(1);
    expect(negotiation.history).toHaveLength(1);
  });

  it("never shows the renter the agency's floor", async () => {
    const { negotiation } = await openNegotiation();
    expect(negotiation).not.toHaveProperty("minPrice");
  });

  it("shows the floor to the agency", async () => {
    const { owner, negotiation, car } = await openNegotiation();
    const res = await agent().get(`/api/negotiations/${negotiation.id}`).set(owner.auth);

    expect(res.status).toBe(200);
    expect(res.body.minPrice).toBe(car.minPrice);
  });

  it("notifies the agency", async () => {
    const { owner } = await openNegotiation();
    const notes = await db.notification.findMany({ where: { userId: owner.id } });
    expect(notes.some((n) => /négociation/i.test(n.title))).toBe(true);
  });

  it("refuses a second open thread on the same car", async () => {
    const { renter, car } = await openNegotiation();

    const again = await agent()
      .post("/api/negotiations")
      .set(renter.auth)
      .send({ carId: car.id, offeredPrice: 340 });

    expect(again.status).toBe(409);
  });

  it("refuses an offer above the list price", async () => {
    const { renter, car } = await scenario();
    const res = await agent()
      .post("/api/negotiations")
      .set(renter.auth)
      .send({ carId: car.id, offeredPrice: 900 });

    expect(res.status).toBe(422);
    // The refusal must not reveal where the floor is.
    expect(JSON.stringify(res.body)).not.toContain("300");
  });

  it("refuses an agency negotiating on its own car", async () => {
    const { owner, car } = await scenario();
    await db.user.update({ where: { id: owner.id }, data: { emailVerifiedAt: new Date() } });

    const res = await agent()
      .post("/api/negotiations")
      .set(owner.auth)
      .send({ carId: car.id, offeredPrice: 330 });

    expect(res.status).toBe(403);
  });

  it("refuses a renter who has not confirmed a contact channel", async () => {
    const owner = await createActor("agency");
    const car = await publishedCar(owner.agencyId!);
    const unconfirmed = await createActor("renter");

    const res = await agent()
      .post("/api/negotiations")
      .set(unconfirmed.auth)
      .send({ carId: car.id, offeredPrice: 330 });

    expect(res.status).toBe(403);
  });

  it("401s without a token", async () => {
    const { car } = await scenario();
    const res = await agent().post("/api/negotiations").send({ carId: car.id, offeredPrice: 330 });
    expect(res.status).toBe(401);
  });
});

describe("authorization", () => {
  it("hides a thread from a stranger behind a 404", async () => {
    const { negotiation } = await openNegotiation();
    const stranger = await negotiatingRenter();

    expect((await agent().get(`/api/negotiations/${negotiation.id}`).set(stranger.auth)).status).toBe(
      404
    );
  });

  it("stops a stranger countering on someone else's thread", async () => {
    const { negotiation } = await openNegotiation();
    const stranger = await negotiatingRenter();

    const res = await agent()
      .post(`/api/negotiations/${negotiation.id}/counter`)
      .set(stranger.auth)
      .send({ offeredPrice: 399 });

    expect(res.status).toBe(404);
  });

  it("stops another agency responding to a thread that isn't theirs", async () => {
    const { negotiation } = await openNegotiation();
    const intruder = await createActor("agency");

    const res = await agent()
      .post(`/api/negotiations/${negotiation.id}/respond`)
      .set(intruder.auth)
      .send({ action: "accept" });

    expect(res.status).toBe(404);
  });

  it("stops the renter from accepting their own offer", async () => {
    const { renter, negotiation } = await openNegotiation();

    const res = await agent()
      .post(`/api/negotiations/${negotiation.id}/respond`)
      .set(renter.auth)
      .send({ action: "accept" });

    expect(res.status).toBe(403);

    const stored = await db.negotiation.findUnique({ where: { id: negotiation.id } });
    expect(stored!.status).toBe("open");
  });

  it("stops the agency posing as the renter with a counter-offer", async () => {
    const { owner, negotiation } = await openNegotiation();

    const res = await agent()
      .post(`/api/negotiations/${negotiation.id}/counter`)
      .set(owner.auth)
      .send({ offeredPrice: 399 });

    expect(res.status).toBe(403);
  });

  it("only lists a caller's own negotiations", async () => {
    const { renter } = await openNegotiation();
    const other = await negotiatingRenter();

    expect((await agent().get("/api/negotiations").set(renter.auth)).body.items).toHaveLength(1);
    expect((await agent().get("/api/negotiations").set(other.auth)).body.items).toHaveLength(0);
  });

  it("shows an agency every negotiation against its fleet", async () => {
    const { owner } = await openNegotiation();
    const res = await agent().get("/api/negotiations").set(owner.auth);

    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].minPrice).toBeDefined();
  });
});

describe("counter-offer flow", () => {
  it("accepts an offer within 10 % of the list price", async () => {
    const { renter, negotiation } = await openNegotiation({ offeredPrice: 310 });

    const res = await agent()
      .post(`/api/negotiations/${negotiation.id}/counter`)
      .set(renter.auth)
      .send({ offeredPrice: 380 });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("accepted");
    expect(res.body.offeredPrice).toBe(380);
  });

  it("counters a mid-range offer and hands the turn to the agency", async () => {
    const { renter, negotiation } = await openNegotiation({ offeredPrice: 310 });

    const res = await agent()
      .post(`/api/negotiations/${negotiation.id}/counter`)
      .set(renter.auth)
      .send({ offeredPrice: 320 });

    expect(res.body.status).toBe("open");
    expect(res.body.currentOfferBy).toBe("agency");
    expect(res.body.offeredPrice).toBeGreaterThan(320);
    expect(res.body.roundCount).toBe(2);
  });

  it("declines an insulting offer", async () => {
    const { renter, negotiation } = await openNegotiation({ offeredPrice: 310 });

    const res = await agent()
      .post(`/api/negotiations/${negotiation.id}/counter`)
      .set(renter.auth)
      .send({ offeredPrice: 100 });

    expect(res.body.status).toBe("declined");
  });

  it("never counters below the agency's floor", async () => {
    const { renter, car, negotiation } = await openNegotiation({ offeredPrice: 310 });

    const res = await agent()
      .post(`/api/negotiations/${negotiation.id}/counter`)
      .set(renter.auth)
      .send({ offeredPrice: 270 });

    if (res.body.status === "open") {
      expect(res.body.offeredPrice).toBeGreaterThanOrEqual(car.minPrice);
    }
  });

  it("writes both sides into the message thread", async () => {
    const { renter, negotiation } = await openNegotiation();
    await agent()
      .post(`/api/negotiations/${negotiation.id}/counter`)
      .set(renter.auth)
      .send({ offeredPrice: 350, message: "C'est mon budget maximum." });

    const messages = await agent().get(`/api/messages/${negotiation.id}`).set(renter.auth);
    const texts = messages.body.map((m: { text: string }) => m.text);
    expect(texts.some((t: string) => t.includes("budget maximum"))).toBe(true);
    expect(messages.body.length).toBeGreaterThanOrEqual(3);
  });

  it("stops after the maximum number of rounds", async () => {
    const { renter, negotiation } = await openNegotiation({ offeredPrice: 305 });
    await db.negotiation.update({ where: { id: negotiation.id }, data: { roundCount: 6 } });

    const res = await agent()
      .post(`/api/negotiations/${negotiation.id}/counter`)
      .set(renter.auth)
      .send({ offeredPrice: 310 });

    expect(res.status).toBe(409);
  });

  it("refuses to continue an expired negotiation", async () => {
    const { renter, negotiation } = await openNegotiation();
    await db.negotiation.update({
      where: { id: negotiation.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const res = await agent()
      .post(`/api/negotiations/${negotiation.id}/counter`)
      .set(renter.auth)
      .send({ offeredPrice: 350 });

    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/expiré/i);
  });

  it("refuses to continue a closed negotiation", async () => {
    const { renter, negotiation } = await openNegotiation();
    await db.negotiation.update({ where: { id: negotiation.id }, data: { status: "declined" } });

    const res = await agent()
      .post(`/api/negotiations/${negotiation.id}/counter`)
      .set(renter.auth)
      .send({ offeredPrice: 350 });

    expect(res.status).toBe(409);
  });
});

describe("agency response", () => {
  it("accepts the renter's standing offer", async () => {
    const { owner, negotiation } = await openNegotiation({ offeredPrice: 330 });

    const res = await agent()
      .post(`/api/negotiations/${negotiation.id}/respond`)
      .set(owner.auth)
      .send({ action: "accept", message: "D'accord pour ce tarif." });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("accepted");
    expect(res.body.offeredPrice).toBe(330);
  });

  it("refuses to accept an offer below its own floor", async () => {
    const { owner, negotiation } = await openNegotiation({ offeredPrice: 330 });
    await db.negotiation.update({ where: { id: negotiation.id }, data: { offeredPrice: 200 } });

    const res = await agent()
      .post(`/api/negotiations/${negotiation.id}/respond`)
      .set(owner.auth)
      .send({ action: "accept" });

    expect(res.status).toBe(409);
  });

  it("counters at a price of the agency's choosing", async () => {
    const { owner, negotiation } = await openNegotiation();

    const res = await agent()
      .post(`/api/negotiations/${negotiation.id}/respond`)
      .set(owner.auth)
      .send({ action: "counter", counterPrice: 370, message: "Voici ma meilleure offre." });

    expect(res.body.status).toBe("open");
    expect(res.body.offeredPrice).toBe(370);
    expect(res.body.currentOfferBy).toBe("agency");
  });

  it("refuses a counter below its own floor or above list", async () => {
    const { owner, negotiation } = await openNegotiation();

    const tooLow = await agent()
      .post(`/api/negotiations/${negotiation.id}/respond`)
      .set(owner.auth)
      .send({ action: "counter", counterPrice: 100 });
    expect(tooLow.status).toBe(422);

    const tooHigh = await agent()
      .post(`/api/negotiations/${negotiation.id}/respond`)
      .set(owner.auth)
      .send({ action: "counter", counterPrice: 900 });
    expect(tooHigh.status).toBe(422);
  });

  it("requires a price when countering", async () => {
    const { owner, negotiation } = await openNegotiation();

    const res = await agent()
      .post(`/api/negotiations/${negotiation.id}/respond`)
      .set(owner.auth)
      .send({ action: "counter" });

    expect(res.status).toBe(422);
  });

  it("declines outright", async () => {
    const { owner, negotiation } = await openNegotiation();

    const res = await agent()
      .post(`/api/negotiations/${negotiation.id}/respond`)
      .set(owner.auth)
      .send({ action: "decline" });

    expect(res.body.status).toBe("declined");
  });
});

describe("withdraw", () => {
  it("lets either party walk away", async () => {
    const { renter, negotiation } = await openNegotiation();

    const res = await agent().post(`/api/negotiations/${negotiation.id}/withdraw`).set(renter.auth);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("declined");
  });

  it("refuses to withdraw a negotiation that became a booking", async () => {
    const { renter, negotiation } = await openNegotiation();
    await db.negotiation.update({ where: { id: negotiation.id }, data: { status: "converted" } });

    const res = await agent().post(`/api/negotiations/${negotiation.id}/withdraw`).set(renter.auth);
    expect(res.status).toBe(409);
  });
});

describe("messaging", () => {
  it("sends and lists messages for both parties", async () => {
    const { owner, renter, negotiation } = await openNegotiation();

    await agent()
      .post(`/api/messages/${negotiation.id}`)
      .set(renter.auth)
      .send({ text: "Le véhicule est-il disponible avec GPS ?" });

    const agencyView = await agent().get(`/api/messages/${negotiation.id}`).set(owner.auth);
    expect(agencyView.body.some((m: { text: string }) => m.text.includes("GPS"))).toBe(true);
  });

  it("posts agency replies under the agency's name, not the employee's", async () => {
    const { owner, renter, negotiation, car } = await openNegotiation();
    await agent().post(`/api/messages/${negotiation.id}`).set(owner.auth).send({ text: "Oui, GPS inclus." });

    const messages = await agent().get(`/api/messages/${negotiation.id}`).set(renter.auth);
    const reply = messages.body.find((m: { text: string }) => m.text === "Oui, GPS inclus.");
    const agency = await db.agency.findUnique({ where: { id: car.agencyId } });
    expect(reply.senderName).toBe(agency!.name);
  });

  it("accepts an attachment without text", async () => {
    const { renter, negotiation } = await openNegotiation();

    const res = await agent()
      .post(`/api/messages/${negotiation.id}`)
      .set(renter.auth)
      .send({ attachmentUrl: "https://cdn.khtaarcar.test/permis.jpg" });

    expect(res.status).toBe(201);
    expect(res.body.attachmentUrl).toContain("permis.jpg");
  });

  it("rejects an insecure attachment link", async () => {
    const { renter, negotiation } = await openNegotiation();

    const res = await agent()
      .post(`/api/messages/${negotiation.id}`)
      .set(renter.auth)
      .send({ attachmentUrl: "http://cdn.khtaarcar.test/permis.jpg" });

    expect(res.status).toBe(422);
  });

  it("rejects an empty message", async () => {
    const { renter, negotiation } = await openNegotiation();
    expect(
      (await agent().post(`/api/messages/${negotiation.id}`).set(renter.auth).send({ text: "  " }))
        .status
    ).toBe(422);
  });

  it("hides the thread from a stranger", async () => {
    const { negotiation } = await openNegotiation();
    const stranger = await negotiatingRenter();

    expect((await agent().get(`/api/messages/${negotiation.id}`).set(stranger.auth)).status).toBe(404);
  });

  it("marks the other side's messages read when the thread is opened", async () => {
    const { owner, renter, negotiation } = await openNegotiation();
    await agent().post(`/api/messages/${negotiation.id}`).set(renter.auth).send({ text: "Bonjour" });

    const before = await agent().get(`/api/messages/${negotiation.id}/unread`).set(owner.auth);
    expect(before.body.unread).toBeGreaterThan(0);

    await agent().get(`/api/messages/${negotiation.id}`).set(owner.auth);

    const after = await agent().get(`/api/messages/${negotiation.id}/unread`).set(owner.auth);
    expect(after.body.unread).toBe(0);
  });

  it("does not let reading your own thread mark your own messages read", async () => {
    const { renter, negotiation } = await openNegotiation();
    await agent().post(`/api/messages/${negotiation.id}`).set(renter.auth).send({ text: "Bonjour" });
    await agent().get(`/api/messages/${negotiation.id}`).set(renter.auth);

    const mine = await db.message.findFirst({
      where: { negotiationId: negotiation.id, senderId: renter.id },
    });
    expect(mine!.readAt).toBeNull();
  });

  it("refuses messages on a closed conversation", async () => {
    const { renter, negotiation } = await openNegotiation();
    await agent().post(`/api/negotiations/${negotiation.id}/withdraw`).set(renter.auth);

    const res = await agent()
      .post(`/api/messages/${negotiation.id}`)
      .set(renter.auth)
      .send({ text: "Encore une question" });

    expect(res.status).toBe(409);
  });
});

describe("blocking", () => {
  it("blocks a user and silences the conversation both ways", async () => {
    const { owner, renter, negotiation, car } = await openNegotiation();

    // The agency blocks the renter; the block is keyed on the agency id,
    // which is the identity the renter converses with.
    await db.block.create({ data: { blockerId: car.agencyId, blockedId: renter.id } });

    const renterSide = await agent()
      .post(`/api/messages/${negotiation.id}`)
      .set(renter.auth)
      .send({ text: "Allô ?" });
    expect(renterSide.status).toBe(403);

    const agencySide = await agent()
      .post(`/api/messages/${negotiation.id}`)
      .set(owner.auth)
      .send({ text: "…" });
    expect(agencySide.status).toBe(403);
  });

  it("blocks and unblocks through the API", async () => {
    const renter = await negotiatingRenter();
    const other = await negotiatingRenter();

    const blocked = await agent()
      .post("/api/moderation/blocks")
      .set(renter.auth)
      .send({ userId: other.id, reason: "Messages insistants" });
    expect(blocked.status).toBe(201);

    expect((await agent().get("/api/moderation/blocks").set(renter.auth)).body).toHaveLength(1);

    const unblocked = await agent()
      .delete(`/api/moderation/blocks/${other.id}`)
      .set(renter.auth);
    expect(unblocked.status).toBe(200);
    expect((await agent().get("/api/moderation/blocks").set(renter.auth)).body).toHaveLength(0);
  });

  it("refuses self-blocking", async () => {
    const renter = await negotiatingRenter();
    const res = await agent()
      .post("/api/moderation/blocks")
      .set(renter.auth)
      .send({ userId: renter.id });

    expect(res.status).toBe(422);
  });

  it("is idempotent — blocking twice is not an error", async () => {
    const renter = await negotiatingRenter();
    const other = await negotiatingRenter();

    await agent().post("/api/moderation/blocks").set(renter.auth).send({ userId: other.id });
    const again = await agent()
      .post("/api/moderation/blocks")
      .set(renter.auth)
      .send({ userId: other.id });

    expect(again.status).toBe(201);
    expect(await db.block.count()).toBe(1);
  });

  it("404s when unblocking someone who was never blocked", async () => {
    const renter = await negotiatingRenter();
    const other = await negotiatingRenter();

    expect((await agent().delete(`/api/moderation/blocks/${other.id}`).set(renter.auth)).status).toBe(
      404
    );
  });
});

describe("reporting", () => {
  it("files a report against a user", async () => {
    const renter = await negotiatingRenter();
    const other = await negotiatingRenter();

    const res = await agent()
      .post("/api/moderation/reports")
      .set(renter.auth)
      .send({ reason: "harassment", reportedUserId: other.id, details: "Messages répétés." });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe("open");
  });

  it("requires a target", async () => {
    const renter = await negotiatingRenter();
    const res = await agent()
      .post("/api/moderation/reports")
      .set(renter.auth)
      .send({ reason: "spam" });

    expect(res.status).toBe(422);
  });

  it("requires detail when the reason is 'other'", async () => {
    const renter = await negotiatingRenter();
    const other = await negotiatingRenter();

    const vague = await agent()
      .post("/api/moderation/reports")
      .set(renter.auth)
      .send({ reason: "other", reportedUserId: other.id, details: "bof" });
    expect(vague.status).toBe(422);

    const detailed = await agent()
      .post("/api/moderation/reports")
      .set(renter.auth)
      .send({ reason: "other", reportedUserId: other.id, details: "Le véhicule livré n'est pas celui annoncé." });
    expect(detailed.status).toBe(201);
  });

  it("refuses self-reporting", async () => {
    const renter = await negotiatingRenter();
    const res = await agent()
      .post("/api/moderation/reports")
      .set(renter.auth)
      .send({ reason: "spam", reportedUserId: renter.id });

    expect(res.status).toBe(422);
  });

  it("throttles a user filing report after report", async () => {
    const renter = await negotiatingRenter();
    const other = await negotiatingRenter();

    for (let i = 0; i < 10; i++) {
      const ok = await agent()
        .post("/api/moderation/reports")
        .set(renter.auth)
        .send({ reason: "spam", reportedUserId: other.id });
      expect(ok.status).toBe(201);
    }

    const blocked = await agent()
      .post("/api/moderation/reports")
      .set(renter.auth)
      .send({ reason: "spam", reportedUserId: other.id });
    expect(blocked.status).toBe(409);
  });
});
