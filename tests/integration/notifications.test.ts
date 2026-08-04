import { beforeEach, describe, expect, it } from "vitest";
import { agent, createActor, db } from "../support/api";
import { InMemoryNotifier, setNotifier } from "../../server/src/lib/notifier";
import { notificationService } from "../../server/src/services/notification.service";

const notifier = new InMemoryNotifier();
setNotifier(notifier);

beforeEach(() => notifier.reset());

async function seed(userId: string, count: number, type: "booking" | "message" = "booking") {
  for (let i = 0; i < count; i++) {
    await db.notification.create({
      data: { userId, title: `Titre ${i}`, message: `Message ${i}`, type },
    });
  }
}

describe("GET /api/notifications", () => {
  it("lists the caller's notifications, newest first", async () => {
    const user = await createActor("renter");
    await seed(user.id, 3);

    const res = await agent().get("/api/notifications").set(user.auth);

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(3);
    expect(res.body.items[0].title).toBe("Titre 2");
    expect(res.body.unread).toBe(3);
  });

  it("never shows another user's notifications", async () => {
    const mine = await createActor("renter");
    const theirs = await createActor("renter");
    await seed(theirs.id, 2);

    expect((await agent().get("/api/notifications").set(mine.auth)).body.items).toHaveLength(0);
  });

  it("filters by type and by unread", async () => {
    const user = await createActor("renter");
    await seed(user.id, 2, "booking");
    await seed(user.id, 1, "message");
    await db.notification.updateMany({ where: { type: "booking" }, data: { read: true } });

    expect((await agent().get("/api/notifications?type=message").set(user.auth)).body.items).toHaveLength(1);
    expect((await agent().get("/api/notifications?unreadOnly=true").set(user.auth)).body.items).toHaveLength(1);
  });

  it("paginates", async () => {
    const user = await createActor("renter");
    await seed(user.id, 5);

    const res = await agent().get("/api/notifications?pageSize=2&page=1").set(user.auth);
    expect(res.body.items).toHaveLength(2);
    expect(res.body.total).toBe(5);
    expect(res.body.totalPages).toBe(3);
  });

  it("401s without a token", async () => {
    expect((await agent().get("/api/notifications")).status).toBe(401);
  });
});

describe("read state", () => {
  it("marks one as read", async () => {
    const user = await createActor("renter");
    await seed(user.id, 1);
    const [notification] = await db.notification.findMany({ where: { userId: user.id } });

    const res = await agent().post(`/api/notifications/${notification!.id}/read`).set(user.auth);

    expect(res.status).toBe(200);
    expect(res.body.read).toBe(true);
    expect(res.body.readAt).toBeTruthy();
  });

  it("is idempotent", async () => {
    const user = await createActor("renter");
    await seed(user.id, 1);
    const [notification] = await db.notification.findMany({ where: { userId: user.id } });

    await agent().post(`/api/notifications/${notification!.id}/read`).set(user.auth);
    const again = await agent().post(`/api/notifications/${notification!.id}/read`).set(user.auth);

    expect(again.status).toBe(200);
    expect(again.body.read).toBe(true);
  });

  it("404s on someone else's notification", async () => {
    const mine = await createActor("renter");
    const theirs = await createActor("renter");
    await seed(theirs.id, 1);
    const [notification] = await db.notification.findMany({ where: { userId: theirs.id } });

    const res = await agent().post(`/api/notifications/${notification!.id}/read`).set(mine.auth);

    expect(res.status).toBe(404);
    const untouched = await db.notification.findUnique({ where: { id: notification!.id } });
    expect(untouched!.read).toBe(false);
  });

  it("marks everything read and reports how many changed", async () => {
    const user = await createActor("renter");
    await seed(user.id, 4);

    const res = await agent().post("/api/notifications/read-all").set(user.auth);

    expect(res.body.updated).toBe(4);
    expect((await agent().get("/api/notifications/unread-count").set(user.auth)).body.unread).toBe(0);
  });

  it("read-all only touches the caller's own", async () => {
    const mine = await createActor("renter");
    const theirs = await createActor("renter");
    await seed(mine.id, 2);
    await seed(theirs.id, 2);

    await agent().post("/api/notifications/read-all").set(mine.auth);

    expect(await db.notification.count({ where: { userId: theirs.id, read: false } })).toBe(2);
  });

  it("deletes one, and refuses someone else's", async () => {
    const mine = await createActor("renter");
    const theirs = await createActor("renter");
    await seed(mine.id, 1);
    await seed(theirs.id, 1);

    const [own] = await db.notification.findMany({ where: { userId: mine.id } });
    const [other] = await db.notification.findMany({ where: { userId: theirs.id } });

    expect((await agent().delete(`/api/notifications/${own!.id}`).set(mine.auth)).status).toBe(204);
    expect((await agent().delete(`/api/notifications/${other!.id}`).set(mine.auth)).status).toBe(404);
    expect(await db.notification.count()).toBe(1);
  });
});

describe("preferences", () => {
  it("returns every type with the platform defaults applied", async () => {
    const user = await createActor("renter");

    const res = await agent().get("/api/notifications/preferences").set(user.auth);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(8);
    expect(res.body.every((p: { isDefault: boolean }) => p.isDefault)).toBe(true);

    const payment = res.body.find((p: { type: string }) => p.type === "payment");
    expect(payment).toMatchObject({ inApp: true, email: true, sms: true });
  });

  it("updates one channel and leaves the rest alone", async () => {
    const user = await createActor("renter");

    const res = await agent()
      .patch("/api/notifications/preferences/payment")
      .set(user.auth)
      .send({ sms: false });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ type: "payment", sms: false, email: true, inApp: true });
  });

  it("rejects an unknown type", async () => {
    const user = await createActor("renter");
    const res = await agent()
      .patch("/api/notifications/preferences/nonsense")
      .set(user.auth)
      .send({ sms: false });

    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it("rejects an empty patch", async () => {
    const user = await createActor("renter");
    expect(
      (await agent().patch("/api/notifications/preferences/booking").set(user.auth).send({})).status
    ).toBe(422);
  });
});

describe("delivery", () => {
  it("e-mails and texts a payment notification by default", async () => {
    const user = await createActor("renter");

    await notificationService.notify({
      userId: user.id,
      title: "Versement effectué",
      message: "Votre paiement a été reversé.",
      type: "payment",
    });

    expect(notifier.emails).toHaveLength(1);
    expect(notifier.sms).toHaveLength(1);
  });

  it("sends nothing externally for a review notification", async () => {
    const user = await createActor("renter");

    await notificationService.notify({
      userId: user.id,
      title: "Nouvel avis",
      message: "Quelqu'un vous a évalué.",
      type: "review",
    });

    expect(notifier.emails).toHaveLength(0);
    expect(notifier.sms).toHaveLength(0);
    expect(await db.notification.count({ where: { userId: user.id } })).toBe(1);
  });

  it("stops sending on a channel the user switched off", async () => {
    const user = await createActor("renter");
    await agent()
      .patch("/api/notifications/preferences/payment")
      .set(user.auth)
      .send({ email: false, sms: false });

    await notificationService.notify({
      userId: user.id,
      title: "Versement",
      message: "…",
      type: "payment",
    });

    expect(notifier.emails).toHaveLength(0);
    expect(notifier.sms).toHaveLength(0);
  });

  it("still records in-app when every channel is switched off", async () => {
    const user = await createActor("renter");
    await agent()
      .patch("/api/notifications/preferences/booking")
      .set(user.auth)
      .send({ inApp: false, email: false, sms: false, push: false });

    await notificationService.notify({
      userId: user.id,
      title: "Réservation refusée",
      message: "…",
      type: "booking",
    });

    const stored = await db.notification.findFirst({ where: { userId: user.id } });
    expect(stored).not.toBeNull();
    expect(stored!.channels).toEqual(["in_app"]);
  });

  it("records which channels were used", async () => {
    const user = await createActor("renter");
    await notificationService.notify({
      userId: user.id,
      title: "Paiement",
      message: "…",
      type: "payment",
    });

    const stored = await db.notification.findFirst({ where: { userId: user.id } });
    expect(stored!.channels).toEqual(["in_app", "email", "sms", "push"]);
  });

  it("notifies every member of an agency", async () => {
    const owner = await createActor("agency");
    await db.user.create({
      data: {
        email: "staff@khtaarcar.test",
        passwordHash: "x",
        name: "Employé",
        phone: "+212600000009",
        role: "agency",
        agencyId: owner.agencyId,
      },
    });

    await notificationService.notifyAgency(owner.agencyId!, "Info", "Message", "booking");

    expect(await db.notification.count()).toBe(2);
  });

  it("stores a link so the client can deep-link", async () => {
    const user = await createActor("renter");
    await notificationService.notify({
      userId: user.id,
      title: "Réservation confirmée",
      message: "…",
      type: "booking",
      link: "/bookings/abc123",
    });

    const stored = await db.notification.findFirst({ where: { userId: user.id } });
    expect(stored!.link).toBe("/bookings/abc123");
  });
});

describe("push tokens", () => {
  it("registers a device", async () => {
    const user = await createActor("renter");

    const res = await agent()
      .post("/api/notifications/push-tokens")
      .set(user.auth)
      .send({ token: "device-token-abcdef123456", platform: "ios" });

    expect(res.status).toBe(201);
    expect(await db.pushToken.count({ where: { userId: user.id } })).toBe(1);
  });

  it("keeps one row per device, not per registration", async () => {
    const user = await createActor("renter");
    const token = { token: "device-token-abcdef123456", platform: "ios" as const };

    await agent().post("/api/notifications/push-tokens").set(user.auth).send(token);
    await agent().post("/api/notifications/push-tokens").set(user.auth).send(token);

    expect(await db.pushToken.count()).toBe(1);
  });

  it("moves a device to whoever signs in on it", async () => {
    const first = await createActor("renter");
    const second = await createActor("renter");
    const token = { token: "shared-device-token-1234", platform: "android" as const };

    await agent().post("/api/notifications/push-tokens").set(first.auth).send(token);
    await agent().post("/api/notifications/push-tokens").set(second.auth).send(token);

    const rows = await db.pushToken.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.userId).toBe(second.id);
  });

  it("refuses to unregister someone else's device", async () => {
    const owner = await createActor("renter");
    const other = await createActor("renter");
    await agent()
      .post("/api/notifications/push-tokens")
      .set(owner.auth)
      .send({ token: "device-token-abcdef123456", platform: "ios" });

    const res = await agent()
      .delete("/api/notifications/push-tokens/device-token-abcdef123456")
      .set(other.auth);

    expect(res.status).toBe(403);
    expect(await db.pushToken.count()).toBe(1);
  });

  it("validates the token and the platform", async () => {
    const user = await createActor("renter");

    expect(
      (await agent()
        .post("/api/notifications/push-tokens")
        .set(user.auth)
        .send({ token: "short", platform: "ios" })).status
    ).toBe(422);

    expect(
      (await agent()
        .post("/api/notifications/push-tokens")
        .set(user.auth)
        .send({ token: "device-token-abcdef123456", platform: "blackberry" })).status
    ).toBe(422);
  });
});
