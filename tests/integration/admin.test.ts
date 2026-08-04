import { beforeEach, describe, expect, it } from "vitest";
import { agent, createActor, createAgency, createCar, daysFromNow, db } from "../support/api";

/** A renter whose documents are sitting in the review queue. */
async function pendingRenter(name = "Amine") {
  const actor = await createActor("renter", { name });
  await db.user.update({
    where: { id: actor.id },
    data: {
      docStatus: "pending",
      status: "pending",
      cinFrontUrl: "https://cdn.test/cin-front.jpg",
      cinBackUrl: "https://cdn.test/cin-back.jpg",
    },
  });
  return actor;
}

describe("admin back office", () => {
  let admin: Awaited<ReturnType<typeof createActor>>;
  let superadmin: Awaited<ReturnType<typeof createActor>>;

  beforeEach(async () => {
    admin = await createActor("admin", { name: "Karim Admin" });
    superadmin = await createActor("superadmin", { name: "Nadia Super" });
  });

  /* ------------------------------------------------------------- access */

  describe("access control", () => {
    it("refuses an anonymous caller", async () => {
      await agent().get("/api/admin/users").expect(401);
    });

    it("refuses a renter", async () => {
      const renter = await createActor("renter");
      await agent().get("/api/admin/users").set(renter.auth).expect(403);
    });

    it("refuses an agency", async () => {
      const agency = await createActor("agency");
      await agent().get("/api/admin/analytics").set(agency.auth).expect(403);
    });

    it("admits an admin", async () => {
      await agent().get("/api/admin/users").set(admin.auth).expect(200);
    });
  });

  /* --------------------------------------------------- document review */

  describe("identity document review", () => {
    it("approving verifies the account and notifies the user", async () => {
      const renter = await pendingRenter();

      const res = await agent()
        .post(`/api/admin/users/${renter.id}/documents`)
        .set(admin.auth)
        .send({ decision: "approve" })
        .expect(200);

      expect(res.body.documents.status).toBe("verified");
      expect(res.body.status).toBe("verified");
      expect(res.body.verified).toBe(true);

      const stored = await db.user.findUnique({ where: { id: renter.id } });
      expect(stored?.docRejectionReason).toBeNull();

      const notifications = await db.notification.findMany({ where: { userId: renter.id } });
      expect(notifications.some((n) => n.type === "document")).toBe(true);
    });

    it("rejecting requires a reason and passes it back to the user", async () => {
      const renter = await pendingRenter();

      const missing = await agent()
        .post(`/api/admin/users/${renter.id}/documents`)
        .set(admin.auth)
        .send({ decision: "reject" })
        .expect(422);
      expect(missing.body.details?.reason).toBeTruthy();

      await agent()
        .post(`/api/admin/users/${renter.id}/documents`)
        .set(admin.auth)
        .send({ decision: "reject", reason: "La photo du permis est illisible." })
        .expect(200);

      const stored = await db.user.findUnique({ where: { id: renter.id } });
      expect(stored?.docStatus).toBe("rejected");
      expect(stored?.status).toBe("rejected");
      expect(stored?.docRejectionReason).toBe("La photo du permis est illisible.");

      // The reason reaches the account holder, not just the audit log.
      const notification = await db.notification.findFirst({
        where: { userId: renter.id, type: "document" },
      });
      expect(notification?.message).toContain("illisible");
    });

    it("refuses to rule on documents nobody uploaded", async () => {
      const renter = await createActor("renter");
      await agent()
        .post(`/api/admin/users/${renter.id}/documents`)
        .set(admin.auth)
        .send({ decision: "approve" })
        .expect(409);
    });

    it("refuses a decision that would change nothing", async () => {
      const renter = await pendingRenter();
      await agent()
        .post(`/api/admin/users/${renter.id}/documents`)
        .set(admin.auth)
        .send({ decision: "approve" })
        .expect(200);

      await agent()
        .post(`/api/admin/users/${renter.id}/documents`)
        .set(admin.auth)
        .send({ decision: "approve" })
        .expect(409);
    });

    it("records who ruled on what", async () => {
      const renter = await pendingRenter();
      await agent()
        .post(`/api/admin/users/${renter.id}/documents`)
        .set(admin.auth)
        .send({ decision: "approve" })
        .expect(200);

      const audit = await db.adminAuditLog.findFirst({ where: { targetId: renter.id } });
      expect(audit?.actorId).toBe(admin.id);
      expect(audit?.action).toBe("user.documents.approve");
    });

    it("an admin may not rule on another admin's documents", async () => {
      const other = await createActor("admin");
      await db.user.update({ where: { id: other.id }, data: { docStatus: "pending" } });

      await agent()
        .post(`/api/admin/users/${other.id}/documents`)
        .set(admin.auth)
        .send({ decision: "approve" })
        .expect(403);

      // A superadmin may.
      await agent()
        .post(`/api/admin/users/${other.id}/documents`)
        .set(superadmin.auth)
        .send({ decision: "approve" })
        .expect(200);
    });

    it("nobody may rule on a superadmin, not even a superadmin", async () => {
      const otherSuper = await createActor("superadmin");
      await db.user.update({ where: { id: otherSuper.id }, data: { docStatus: "pending" } });

      await agent()
        .post(`/api/admin/users/${otherSuper.id}/documents`)
        .set(superadmin.auth)
        .send({ decision: "approve" })
        .expect(403);
    });
  });

  /* -------------------------------------------------------- agency KYC */

  describe("agency document review", () => {
    it("rejecting a company also takes its listings off the market", async () => {
      const agency = await createAgency();
      await db.agency.update({
        where: { id: agency.id },
        data: { docStatus: "pending", rcDocUrl: "https://cdn.test/rc.pdf" },
      });
      const owner = await createActor("agency", { agencyId: agency.id });
      const car = await createCar(agency.id);
      await db.car.update({ where: { id: car.id }, data: { status: "published" } });

      const res = await agent()
        .post(`/api/admin/agencies/${agency.id}/documents`)
        .set(admin.auth)
        .send({ decision: "reject", reason: "Registre de commerce expiré." })
        .expect(200);

      expect(res.body.archivedListings).toBe(1);

      const stored = await db.car.findUnique({ where: { id: car.id } });
      expect(stored?.status).toBe("archived");

      // Every member of the company is told, not just whoever signed up.
      const notified = await db.notification.count({ where: { userId: owner.id } });
      expect(notified).toBeGreaterThan(0);
    });

    it("approving verifies the company", async () => {
      const agency = await createAgency({ verified: false });
      await db.agency.update({ where: { id: agency.id }, data: { docStatus: "pending" } });

      const res = await agent()
        .post(`/api/admin/agencies/${agency.id}/documents`)
        .set(admin.auth)
        .send({ decision: "approve" })
        .expect(200);

      expect(res.body.verified).toBe(true);
      expect(res.body.status).toBe("verified");
    });
  });

  /* ------------------------------------------------------ vehicle docs */

  describe("vehicle document review", () => {
    it("rejecting archives the listing in the same transaction", async () => {
      const agency = await createAgency();
      await createActor("agency", { agencyId: agency.id });
      const car = await createCar(agency.id);
      await db.car.update({
        where: { id: car.id },
        data: { docStatus: "pending", status: "published" },
      });

      await agent()
        .post(`/api/admin/cars/${car.id}/documents`)
        .set(admin.auth)
        .send({ decision: "reject", reason: "Carte grise absente." })
        .expect(200);

      const stored = await db.car.findUnique({ where: { id: car.id } });
      expect(stored?.status).toBe("archived");
      expect(stored?.docRejectionReason).toBe("Carte grise absente.");
    });

    it("refuses to publish a vehicle whose papers are not validated", async () => {
      const agency = await createAgency();
      const car = await createCar(agency.id);

      await agent()
        .post(`/api/admin/cars/${car.id}/moderate`)
        .set(admin.auth)
        .send({ action: "publish" })
        .expect(409);
    });

    it("publishes a vehicle once its papers are validated", async () => {
      const agency = await createAgency();
      const car = await createCar(agency.id);
      await db.car.update({ where: { id: car.id }, data: { docStatus: "verified" } });

      const res = await agent()
        .post(`/api/admin/cars/${car.id}/moderate`)
        .set(admin.auth)
        .send({ action: "publish" })
        .expect(200);

      expect(res.body.status).toBe("published");
    });
  });

  /* --------------------------------------------------------- suspension */

  describe("suspension", () => {
    it("suspends the account, kills its sessions and archives its listings", async () => {
      const agency = await createAgency();
      const owner = await createActor("agency", { agencyId: agency.id });
      const car = await createCar(agency.id);
      await db.car.update({ where: { id: car.id }, data: { status: "published" } });

      // A live session exists before the suspension.
      await db.refreshToken.create({
        data: {
          userId: owner.id,
          tokenHash: `hash-${owner.id}`,
          expiresAt: new Date(Date.now() + 86_400_000),
        },
      });

      await agent()
        .post(`/api/admin/users/${owner.id}/suspend`)
        .set(admin.auth)
        .send({ reason: "Fraude avérée sur trois réservations." })
        .expect(200);

      const stored = await db.user.findUnique({ where: { id: owner.id } });
      expect(stored?.status).toBe("suspended");
      expect(stored?.suspendedReason).toContain("Fraude");

      // A suspension the suspended user does not notice is not a suspension.
      const live = await db.refreshToken.count({ where: { userId: owner.id, revokedAt: null } });
      expect(live).toBe(0);

      const listing = await db.car.findUnique({ where: { id: car.id } });
      expect(listing?.status).toBe("archived");
    });

    it("requires a reason", async () => {
      const renter = await createActor("renter");
      await agent()
        .post(`/api/admin/users/${renter.id}/suspend`)
        .set(admin.auth)
        .send({ reason: "x" })
        .expect(422);
    });

    it("refuses suspending an already-suspended account", async () => {
      const renter = await createActor("renter");
      await agent()
        .post(`/api/admin/users/${renter.id}/suspend`)
        .set(admin.auth)
        .send({ reason: "Comportement abusif répété." })
        .expect(200);

      await agent()
        .post(`/api/admin/users/${renter.id}/suspend`)
        .set(admin.auth)
        .send({ reason: "Comportement abusif répété." })
        .expect(409);
    });

    it("refuses self-suspension", async () => {
      await agent()
        .post(`/api/admin/users/${admin.id}/suspend`)
        .set(admin.auth)
        .send({ reason: "Test de contournement." })
        .expect(403);
    });

    it("reinstating never grants a verification the documents never earned", async () => {
      const renter = await createActor("renter");
      await agent()
        .post(`/api/admin/users/${renter.id}/suspend`)
        .set(admin.auth)
        .send({ reason: "Vérification en cours." })
        .expect(200);

      const res = await agent()
        .post(`/api/admin/users/${renter.id}/reinstate`)
        .set(admin.auth)
        .send({})
        .expect(200);

      // Documents were never uploaded, so the account goes back to pending.
      expect(res.body.status).toBe("pending");
      const stored = await db.user.findUnique({ where: { id: renter.id } });
      expect(stored?.suspendedReason).toBeNull();
    });

    it("refuses reinstating an account that is not suspended", async () => {
      const renter = await createActor("renter");
      await agent()
        .post(`/api/admin/users/${renter.id}/reinstate`)
        .set(admin.auth)
        .send({})
        .expect(409);
    });

    it("approving documents does not lift a suspension", async () => {
      const renter = await pendingRenter();
      await agent()
        .post(`/api/admin/users/${renter.id}/suspend`)
        .set(admin.auth)
        .send({ reason: "Enquête en cours sur ce compte." })
        .expect(200);

      await agent()
        .post(`/api/admin/users/${renter.id}/documents`)
        .set(admin.auth)
        .send({ decision: "approve" })
        .expect(200);

      const stored = await db.user.findUnique({ where: { id: renter.id } });
      expect(stored?.docStatus).toBe("verified");
      expect(stored?.status).toBe("suspended");
    });
  });

  /* ----------------------------------------------------------- deletion */

  describe("deletion", () => {
    it("erases an account that never did anything", async () => {
      const renter = await createActor("renter");
      await agent().delete(`/api/admin/users/${renter.id}`).set(admin.auth).expect(200);
      expect(await db.user.findUnique({ where: { id: renter.id } })).toBeNull();
    });

    it("refuses to erase an account with rental history", async () => {
      const agency = await createAgency();
      const car = await createCar(agency.id);
      const renter = await createActor("renter");
      await db.booking.create({
        data: {
          carId: car.id,
          renterId: renter.id,
          agencyId: agency.id,
          startDate: new Date(daysFromNow(3)),
          endDate: new Date(daysFromNow(5)),
          pricePerDay: 400,
          totalPrice: 800,
          paymentMethod: "card",
        },
      });

      const res = await agent()
        .delete(`/api/admin/users/${renter.id}`)
        .set(admin.auth)
        .expect(409);
      expect(res.body.message).toContain("Suspendez");

      // The account survives — this is the fix for a raw FK error.
      expect(await db.user.findUnique({ where: { id: renter.id } })).not.toBeNull();
    });

    it("keeps the audit record of a deletion after the account is gone", async () => {
      const renter = await createActor("renter");
      await agent().delete(`/api/admin/users/${renter.id}`).set(admin.auth).expect(200);

      const audit = await db.adminAuditLog.findFirst({
        where: { targetId: renter.id, action: "user.delete" },
      });
      expect(audit).not.toBeNull();
      expect(audit?.actorId).toBe(admin.id);
    });

    it("refuses to erase a vehicle that has been booked", async () => {
      const agency = await createAgency();
      const car = await createCar(agency.id);
      const renter = await createActor("renter");
      await db.booking.create({
        data: {
          carId: car.id,
          renterId: renter.id,
          agencyId: agency.id,
          startDate: new Date(daysFromNow(3)),
          endDate: new Date(daysFromNow(5)),
          pricePerDay: 400,
          totalPrice: 800,
          paymentMethod: "card",
        },
      });

      await agent().delete(`/api/admin/cars/${car.id}`).set(admin.auth).expect(409);
    });
  });

  /* ------------------------------------------------------------ reports */

  describe("moderation queue", () => {
    async function fileReport(reporterAuth: { Authorization: string }, reportedUserId: string) {
      const res = await agent()
        .post("/api/moderation/reports")
        .set(reporterAuth)
        .send({ reportedUserId, reason: "harassment", details: "Messages insultants." })
        .expect(201);
      return res.body.id as string;
    }

    it("lists reports with the parties resolved to names", async () => {
      const reporter = await createActor("renter", { name: "Sara" });
      const offender = await createActor("renter", { name: "Youssef" });
      await fileReport(reporter.auth, offender.id);

      const res = await agent().get("/api/admin/reports?status=open").set(admin.auth).expect(200);

      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0].reporter.name).toBe("Sara");
      expect(res.body.items[0].reportedUser.name).toBe("Youssef");
    });

    it("resolving stamps the resolver and notifies the reporter", async () => {
      const reporter = await createActor("renter");
      const offender = await createActor("renter");
      const reportId = await fileReport(reporter.auth, offender.id);

      const res = await agent()
        .post(`/api/admin/reports/${reportId}/resolve`)
        .set(admin.auth)
        .send({ status: "resolved", note: "Compte averti." })
        .expect(200);

      expect(res.body.status).toBe("resolved");
      expect(res.body.resolvedById).toBe(admin.id);
      expect(res.body.resolvedAt).toBeTruthy();

      const notified = await db.notification.count({ where: { userId: reporter.id } });
      expect(notified).toBeGreaterThan(0);
    });

    it("taking a report in hand does not close it", async () => {
      const reporter = await createActor("renter");
      const offender = await createActor("renter");
      const reportId = await fileReport(reporter.auth, offender.id);

      const res = await agent()
        .post(`/api/admin/reports/${reportId}/resolve`)
        .set(admin.auth)
        .send({ status: "reviewing" })
        .expect(200);

      expect(res.body.status).toBe("reviewing");
      expect(res.body.resolvedAt).toBeUndefined();
    });

    it("refuses reopening a closed report", async () => {
      const reporter = await createActor("renter");
      const offender = await createActor("renter");
      const reportId = await fileReport(reporter.auth, offender.id);

      await agent()
        .post(`/api/admin/reports/${reportId}/resolve`)
        .set(admin.auth)
        .send({ status: "dismissed" })
        .expect(200);

      await agent()
        .post(`/api/admin/reports/${reportId}/resolve`)
        .set(admin.auth)
        .send({ status: "resolved" })
        .expect(409);
    });
  });

  /* ---------------------------------------------------------- analytics */

  describe("analytics", () => {
    it("reports the queues and an empty revenue picture on a fresh platform", async () => {
      const res = await agent().get("/api/admin/analytics").set(admin.auth).expect(200);

      expect(res.body.revenue.gmv).toBe(0);
      expect(res.body.cancellationRate).toBe(0);
      expect(res.body.queues).toMatchObject({
        pendingUserDocs: 0,
        pendingAgencyDocs: 0,
        pendingCarDocs: 0,
        openReports: 0,
      });
    });

    it("counts what is waiting in each queue", async () => {
      await pendingRenter("Un");
      await pendingRenter("Deux");

      const res = await agent().get("/api/admin/analytics").set(admin.auth).expect(200);
      expect(res.body.queues.pendingUserDocs).toBe(2);
    });

    it("excludes reversed payouts from revenue and reports them separately", async () => {
      const agency = await createAgency();
      const car = await createCar(agency.id);
      const renter = await createActor("renter");

      async function payout(status: "released" | "reversed", gross: number) {
        const booking = await db.booking.create({
          data: {
            carId: car.id,
            renterId: renter.id,
            agencyId: agency.id,
            startDate: new Date(daysFromNow(1)),
            endDate: new Date(daysFromNow(2)),
            pricePerDay: gross,
            totalPrice: gross,
            paymentMethod: "card",
          },
        });
        await db.payout.create({
          data: {
            bookingId: booking.id,
            agencyId: agency.id,
            grossAmount: gross,
            commissionPct: 10,
            commissionAmount: Math.round(gross * 0.1),
            netAmount: gross - Math.round(gross * 0.1),
            status,
          },
        });
      }

      await payout("released", 1000);
      await payout("reversed", 500);

      const res = await agent().get("/api/admin/analytics").set(admin.auth).expect(200);
      expect(res.body.revenue.gmv).toBe(1000);
      expect(res.body.revenue.releasedCommission).toBe(100);
      expect(res.body.revenue.reversedAmount).toBe(500);
    });

    it("refuses an inverted date range", async () => {
      await agent()
        .get("/api/admin/analytics?from=2026-06-01&to=2026-01-01")
        .set(admin.auth)
        .expect(422);
    });
  });

  /* --------------------------------------------------- staff & commission */

  describe("staff accounts", () => {
    it("refuses an admin creating another admin", async () => {
      await agent()
        .post("/api/admin/staff")
        .set(admin.auth)
        .send({
          name: "Nouvel Admin",
          email: "nouveau@khtaarcar.ma",
          phone: "+212600112233",
          temporaryPassword: "TempPassword123!",
        })
        .expect(403);
    });

    it("lets a superadmin create an admin", async () => {
      const res = await agent()
        .post("/api/admin/staff")
        .set(superadmin.auth)
        .send({
          name: "Nouvel Admin",
          email: "nouveau@khtaarcar.ma",
          phone: "+212600112233",
          temporaryPassword: "TempPassword123!",
        })
        .expect(201);

      expect(res.body.role).toBe("admin");
      expect(res.body.status).toBe("verified");

      const stored = await db.user.findUnique({ where: { email: "nouveau@khtaarcar.ma" } });
      expect(stored?.role).toBe("admin");
      // The password is hashed, never stored or echoed back as given.
      expect(stored?.passwordHash).not.toBe("TempPassword123!");
      expect(JSON.stringify(res.body)).not.toContain("TempPassword123!");
    });

    it("refuses outright when the caller asks for a superadmin", async () => {
      // A loud 422 rather than a silent downgrade: the caller learns their
      // request was wrong instead of assuming it succeeded as written.
      const res = await agent()
        .post("/api/admin/staff")
        .set(superadmin.auth)
        .send({
          name: "Escalade",
          email: "escalade@khtaarcar.ma",
          phone: "+212600112233",
          role: "superadmin",
          temporaryPassword: "TempPassword123!",
        })
        .expect(422);

      expect(res.body.details?.role).toBeTruthy();
      expect(await db.user.findUnique({ where: { email: "escalade@khtaarcar.ma" } })).toBeNull();
    });

    it("requires a temporary password long enough to be worth having", async () => {
      await agent()
        .post("/api/admin/staff")
        .set(superadmin.auth)
        .send({
          name: "Court",
          email: "court@khtaarcar.ma",
          phone: "+212600112233",
          temporaryPassword: "short",
        })
        .expect(422);
    });

    it("refuses a duplicate e-mail", async () => {
      await agent()
        .post("/api/admin/staff")
        .set(superadmin.auth)
        .send({
          name: "Doublon",
          email: admin.email,
          phone: "+212600112233",
          temporaryPassword: "TempPassword123!",
        })
        .expect(409);
    });
  });

  describe("commission", () => {
    it("falls back to the configured default before anyone changes it", async () => {
      const res = await agent().get("/api/admin/settings/commission").set(admin.auth).expect(200);
      expect(res.body.source).toBe("environment");
      expect(typeof res.body.pct).toBe("number");
    });

    it("refuses an admin changing it", async () => {
      await agent()
        .put("/api/admin/settings/commission")
        .set(admin.auth)
        .send({ commissionPct: 20 })
        .expect(403);
    });

    it("lets a superadmin change it and records the change", async () => {
      const res = await agent()
        .put("/api/admin/settings/commission")
        .set(superadmin.auth)
        .send({ commissionPct: 15.5, reason: "Nouvelle grille tarifaire." })
        .expect(200);

      expect(res.body.commissionPct).toBe(15.5);

      const readBack = await agent()
        .get("/api/admin/settings/commission")
        .set(admin.auth)
        .expect(200);
      expect(readBack.body.pct).toBe(15.5);
      expect(readBack.body.source).toBe("database");

      const audit = await db.adminAuditLog.findFirst({ where: { action: "settings.commission" } });
      expect(audit?.actorId).toBe(superadmin.id);
    });

    it("refuses a rate above the ceiling", async () => {
      await agent()
        .put("/api/admin/settings/commission")
        .set(superadmin.auth)
        .send({ commissionPct: 95 })
        .expect(422);
    });

    it("never rewrites a payout that already exists", async () => {
      const agency = await createAgency();
      const car = await createCar(agency.id);
      const renter = await createActor("renter");
      const booking = await db.booking.create({
        data: {
          carId: car.id,
          renterId: renter.id,
          agencyId: agency.id,
          startDate: new Date(daysFromNow(1)),
          endDate: new Date(daysFromNow(2)),
          pricePerDay: 1000,
          totalPrice: 1000,
          paymentMethod: "card",
        },
      });
      await db.payout.create({
        data: {
          bookingId: booking.id,
          agencyId: agency.id,
          grossAmount: 1000,
          commissionPct: 12,
          commissionAmount: 120,
          netAmount: 880,
          status: "pending",
        },
      });

      await agent()
        .put("/api/admin/settings/commission")
        .set(superadmin.auth)
        .send({ commissionPct: 30 })
        .expect(200);

      // An agency is never re-billed for a booking it already earned.
      const stored = await db.payout.findUnique({ where: { bookingId: booking.id } });
      expect(stored?.commissionPct).toBe(12);
      expect(stored?.netAmount).toBe(880);
    });
  });

  /* ---------------------------------------------------------- audit log */

  describe("audit log", () => {
    it("is queryable by target", async () => {
      const renter = await pendingRenter();
      await agent()
        .post(`/api/admin/users/${renter.id}/documents`)
        .set(admin.auth)
        .send({ decision: "reject", reason: "Documents flous." })
        .expect(200);

      const res = await agent()
        .get(`/api/admin/audit?targetId=${renter.id}`)
        .set(admin.auth)
        .expect(200);

      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0]).toMatchObject({
        action: "user.documents.reject",
        actorId: admin.id,
        reason: "Documents flous.",
      });
    });
  });

  /* ---------------------------------------------------- listing & paging */

  describe("queues", () => {
    it("paginates rather than dumping every account", async () => {
      await Promise.all([pendingRenter("A"), pendingRenter("B"), pendingRenter("C")]);

      const res = await agent()
        .get("/api/admin/users?docStatus=pending&pageSize=2")
        .set(admin.auth)
        .expect(200);

      expect(res.body.items).toHaveLength(2);
      expect(res.body.total).toBe(3);
      expect(res.body.totalPages).toBe(2);
    });

    it("never leaks a password hash", async () => {
      await pendingRenter();
      const res = await agent().get("/api/admin/users").set(admin.auth).expect(200);
      expect(JSON.stringify(res.body)).not.toContain("passwordHash");
    });

    it("searches by name and e-mail", async () => {
      await pendingRenter("Fatima Zahra");
      await pendingRenter("Hicham");

      const res = await agent()
        .get("/api/admin/users?q=fatima")
        .set(admin.auth)
        .expect(200);

      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0].name).toBe("Fatima Zahra");
    });

    it("rejects an out-of-range page size", async () => {
      await agent().get("/api/admin/users?pageSize=5000").set(admin.auth).expect(422);
    });

    it("lists bookings whose money is still held as disputes", async () => {
      const agency = await createAgency();
      const car = await createCar(agency.id);
      const renter = await createActor("renter");
      await db.booking.create({
        data: {
          carId: car.id,
          renterId: renter.id,
          agencyId: agency.id,
          startDate: new Date(daysFromNow(1)),
          endDate: new Date(daysFromNow(3)),
          pricePerDay: 400,
          totalPrice: 800,
          paymentMethod: "card",
          status: "paid_reserved",
          paymentStatus: "held_escrow",
        },
      });

      const res = await agent().get("/api/admin/disputes").set(admin.auth).expect(200);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0].totalPrice).toBe(800);
      expect(res.body.items[0].car.model).toBe("Duster");
    });
  });
});
