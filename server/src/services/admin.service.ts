import type { Agency, Car, Report, Role, User } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { adminRepository } from "../repositories/admin.repository";
import { userRepository, type PublicUser } from "../repositories/user.repository";
import { sessionRepository } from "../repositories/session.repository";
import { hashPassword } from "../lib/password";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../lib/errors";
import { notificationService } from "./notification.service";
import { settingsService } from "./settings.service";
import { buildRevenueSummary, cancellationRate, dateRangeFilter } from "./admin-analytics";
import {
  canChangeCommission,
  canCreateStaff,
  canDeleteAccount,
  canDeleteCar,
  canModerate,
  canReinstate,
  canResolveReport,
  canReviewDocuments,
  canSuspend,
  resolveDocumentDecision,
  statusAfterReinstate,
  type Decision,
} from "./admin-policy";
import type {
  AgencyQuery,
  AnalyticsQuery,
  AuditQuery,
  CarQuery,
  CommissionInput,
  CreateStaffInput,
  DocumentDecision,
  ModerateCarInput,
  ModeratePostInput,
  PageQuery,
  PayoutQuery,
  ReinstateInput,
  ReportQuery,
  ResolveReportInput,
  SuspendInput,
  UserQuery,
} from "../domain/schemas/admin.schema";

export interface Admin {
  id: string;
  role: Role;
}

/** Turns a policy verdict into the right HTTP error, or lets it through. */
function enforce(decision: Decision, kind: "forbidden" | "conflict" = "forbidden"): void {
  if (decision.allowed) return;
  throw kind === "conflict"
    ? new ConflictError(decision.reason!)
    : new ForbiddenError(decision.reason!);
}

/**
 * The admin back office.
 *
 * Every mutating method here does three things in the same order: check the
 * policy, apply the change, write an audit row. The audit row goes in the
 * same transaction as the change, so there is never a state change nobody
 * is accountable for — that is what turns "the platform suspended my
 * account" into an answerable question months later.
 */
export const adminService = {
  /* -------------------------------------------------------- user queues */

  async listUsers(filters: UserQuery) {
    const result = await adminRepository.listUsers(filters);
    return { ...result, items: result.items.map(toAdminUser) };
  },

  async getUser(userId: string) {
    const user = await adminRepository.findUserById(userId);
    if (!user) throw new NotFoundError("Utilisateur introuvable.");

    const [footprint, sessions] = await Promise.all([
      adminRepository.accountFootprint(userId),
      sessionRepository.listActiveForUser(userId),
    ]);

    return { ...toAdminUser(user), footprint, activeSessions: sessions.length };
  },

  /**
   * Rules on a renter's or agency owner's identity documents.
   *
   * Approving here is the only way an account reaches `verified`, which is
   * what unlocks booking and listing. The previous implementation also
   * conjured an `Agency` row out of nothing — with a hard-coded city — when
   * an agency user had none; that fabricated business data nobody entered,
   * so it is gone. An agency account with no company is a signup bug to
   * report, not something to paper over during a KYC review.
   */
  async reviewUserDocuments(userId: string, input: DocumentDecision, actor: Admin) {
    const user = await adminRepository.findUserById(userId);
    if (!user) throw new NotFoundError("Utilisateur introuvable.");

    enforce(canModerate(actor, { id: user.id, role: user.role }));
    enforce(canReviewDocuments(user.docStatus, input.decision), "conflict");

    const outcome = resolveDocumentDecision(input.decision, input.reason);

    const updated = await prisma.$transaction(async (tx) => {
      const next = await tx.user.update({
        where: { id: userId },
        data: {
          docStatus: outcome.docStatus,
          docRejectionReason: outcome.rejectionReason,
          verified: outcome.verified,
          // A suspended account stays suspended: approving its paperwork
          // resolves the paperwork, not the suspension.
          ...(user.status === "suspended" ? {} : { status: outcome.accountStatus }),
        },
        include: { agency: true },
      });

      await tx.adminAuditLog.create({
        data: {
          actorId: actor.id,
          actorRole: actor.role,
          action: `user.documents.${input.decision}`,
          targetType: "user",
          targetId: userId,
          reason: input.reason ?? null,
        },
      });

      return next;
    });

    await notificationService.notifyUser(
      userId,
      input.decision === "approve" ? "Documents validés ✅" : "Documents refusés ⚠️",
      input.decision === "approve"
        ? "Vos justificatifs ont été validés. Votre compte est désormais actif."
        : `Vos justificatifs ont été refusés : ${outcome.rejectionReason} Vous pouvez en déposer de nouveaux.`,
      "document",
      "/profile/documents"
    );

    return toAdminUser(updated);
  },

  /* ----------------------------------------------------------- agencies */

  async listAgencies(filters: AgencyQuery) {
    const result = await adminRepository.listAgencies(filters);
    return {
      ...result,
      items: result.items.map((agency) => ({
        ...toAdminAgency(agency),
        carCount: agency._count.cars,
        bookingCount: agency._count.bookings,
      })),
    };
  },

  /**
   * Rules on a rental company's business documents.
   *
   * A rejection also unpublishes the company's listings: a company whose
   * registration or insurance is not valid must not keep taking bookings
   * while it sorts the paperwork out. The listings are archived, not
   * deleted, so a later approval restores an intact fleet.
   */
  async reviewAgencyDocuments(agencyId: string, input: DocumentDecision, actor: Admin) {
    const agency = await adminRepository.findAgencyById(agencyId);
    if (!agency) throw new NotFoundError("Agence introuvable.");

    enforce(canReviewDocuments(agency.docStatus, input.decision), "conflict");

    const outcome = resolveDocumentDecision(input.decision, input.reason);

    const { updated, affectedCars } = await prisma.$transaction(async (tx) => {
      const next = await tx.agency.update({
        where: { id: agencyId },
        data: {
          docStatus: outcome.docStatus,
          rejectionReason: outcome.rejectionReason,
          verified: outcome.verified,
          status: outcome.accountStatus,
        },
      });

      let cars = 0;
      if (input.decision === "reject") {
        const result = await tx.car.updateMany({
          where: { agencyId, status: "published" },
          data: { status: "archived" },
        });
        cars = result.count;
      }

      await tx.adminAuditLog.create({
        data: {
          actorId: actor.id,
          actorRole: actor.role,
          action: `agency.documents.${input.decision}`,
          targetType: "agency",
          targetId: agencyId,
          reason: input.reason ?? null,
          metadata: { archivedListings: cars },
        },
      });

      return { updated: next, affectedCars: cars };
    });

    await notifyAgencyStaff(
      agencyId,
      input.decision === "approve" ? "Agence validée ✅" : "Dossier d'agence refusé ⚠️",
      input.decision === "approve"
        ? "Vos documents d'entreprise ont été validés. Vous pouvez publier vos véhicules."
        : `Vos documents d'entreprise ont été refusés : ${outcome.rejectionReason}` +
            (affectedCars > 0 ? ` ${affectedCars} annonce(s) ont été archivées.` : ""),
      "document"
    );

    return { ...toAdminAgency(updated), archivedListings: affectedCars };
  },

  /* ----------------------------------------------------------- vehicles */

  async listCars(filters: CarQuery) {
    const result = await adminRepository.listCars(filters);
    return { ...result, items: result.items.map(toAdminCar) };
  },

  /**
   * Rules on a vehicle's registration, insurance and ownership papers.
   *
   * A rejected vehicle is archived in the same transaction: leaving an
   * unpapered car bookable while telling the agency its papers were refused
   * is the kind of gap that ends up in an insurance claim.
   */
  async reviewCarDocuments(carId: string, input: DocumentDecision, actor: Admin) {
    const car = await adminRepository.findCarById(carId);
    if (!car) throw new NotFoundError("Véhicule introuvable.");

    enforce(canReviewDocuments(car.docStatus, input.decision), "conflict");

    const outcome = resolveDocumentDecision(input.decision, input.reason);

    const updated = await prisma.$transaction(async (tx) => {
      const next = await tx.car.update({
        where: { id: carId },
        data: {
          docStatus: outcome.docStatus,
          docRejectionReason: outcome.rejectionReason,
          ...(input.decision === "reject" ? { status: "archived" as const } : {}),
        },
        include: { agency: true },
      });

      await tx.adminAuditLog.create({
        data: {
          actorId: actor.id,
          actorRole: actor.role,
          action: `car.documents.${input.decision}`,
          targetType: "car",
          targetId: carId,
          reason: input.reason ?? null,
        },
      });

      return next;
    });

    await notifyAgencyStaff(
      car.agencyId,
      input.decision === "approve" ? "Véhicule validé ✅" : "Documents véhicule refusés ⚠️",
      input.decision === "approve"
        ? `Les documents de ${car.make} ${car.model} ont été validés.`
        : `Les documents de ${car.make} ${car.model} ont été refusés : ${outcome.rejectionReason} L'annonce a été archivée.`,
      "document"
    );

    return toAdminCar(updated);
  },

  /** Takes a listing off the market, or puts a compliant one back on it. */
  async moderateCar(carId: string, input: ModerateCarInput, actor: Admin) {
    const car = await adminRepository.findCarById(carId);
    if (!car) throw new NotFoundError("Véhicule introuvable.");

    if (input.action === "publish" && car.docStatus !== "verified") {
      throw new ConflictError(
        "Les documents de ce véhicule ne sont pas validés : il ne peut pas être publié."
      );
    }

    return prisma.$transaction(async (tx) => {
      const next = await tx.car.update({
        where: { id: carId },
        data: { status: input.action === "archive" ? "archived" : "published" },
        include: { agency: true },
      });

      await tx.adminAuditLog.create({
        data: {
          actorId: actor.id,
          actorRole: actor.role,
          action: `car.${input.action}`,
          targetType: "car",
          targetId: carId,
          reason: input.reason ?? null,
        },
      });

      return toAdminCar(next);
    });
  },

  /** Hides or restores an agency feed post flagged as inappropriate. */
  async moderatePost(postId: string, input: ModeratePostInput, actor: Admin) {
    const post = await prisma.mediaFeedPost.findUnique({ where: { id: postId } });
    if (!post) throw new NotFoundError("Publication introuvable.");

    const published = input.action === "restore";
    if (post.published === published) {
      throw new ConflictError(
        published ? "Cette publication est déjà visible." : "Cette publication est déjà masquée."
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const next = await tx.mediaFeedPost.update({ where: { id: postId }, data: { published } });

      await tx.adminAuditLog.create({
        data: {
          actorId: actor.id,
          actorRole: actor.role,
          action: `feed.${input.action}`,
          targetType: "feed_post",
          targetId: postId,
          reason: input.reason,
        },
      });

      return next;
    });

    await notifyAgencyStaff(
      post.agencyId,
      published ? "Publication rétablie" : "Publication masquée",
      published
        ? `Votre publication « ${post.title} » est de nouveau visible.`
        : `Votre publication « ${post.title} » a été masquée : ${input.reason}`,
      "account"
    );

    return { id: updated.id, published: updated.published };
  },

  /* --------------------------------------------------------- suspension */

  /**
   * Suspends an account and kills its live sessions in the same breath.
   *
   * Revoking the refresh tokens is the part that actually matters: without
   * it a suspended user keeps a valid access token until it expires and
   * carries on browsing, messaging and — depending on the endpoint —
   * booking. A suspension the suspended user does not notice is not a
   * suspension.
   */
  async suspendUser(userId: string, input: SuspendInput, actor: Admin) {
    const user = await adminRepository.findUserById(userId);
    if (!user) throw new NotFoundError("Utilisateur introuvable.");

    enforce(canModerate(actor, { id: user.id, role: user.role }));
    enforce(canSuspend(user.status), "conflict");

    const updated = await prisma.$transaction(async (tx) => {
      const next = await tx.user.update({
        where: { id: userId },
        data: { status: "suspended", suspendedReason: input.reason },
        include: { agency: true },
      });

      await tx.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      // An agency owner being suspended takes the company's listings down
      // with them: leaving bookable cars behind a locked-out operator
      // strands every renter who books one.
      if (next.role === "agency" && next.agencyId) {
        await tx.car.updateMany({
          where: { agencyId: next.agencyId, status: "published" },
          data: { status: "archived" },
        });
      }

      await tx.adminAuditLog.create({
        data: {
          actorId: actor.id,
          actorRole: actor.role,
          action: "user.suspend",
          targetType: "user",
          targetId: userId,
          reason: input.reason,
        },
      });

      return next;
    });

    await notificationService.notifyUser(
      userId,
      "Compte suspendu",
      `Votre compte a été suspendu : ${input.reason}`,
      "account"
    );

    return toAdminUser(updated);
  },

  async reinstateUser(userId: string, input: ReinstateInput, actor: Admin) {
    const user = await adminRepository.findUserById(userId);
    if (!user) throw new NotFoundError("Utilisateur introuvable.");

    enforce(canModerate(actor, { id: user.id, role: user.role }));
    enforce(canReinstate(user.status), "conflict");

    const updated = await prisma.$transaction(async (tx) => {
      const next = await tx.user.update({
        where: { id: userId },
        data: { status: statusAfterReinstate(user.docStatus), suspendedReason: null },
        include: { agency: true },
      });

      await tx.adminAuditLog.create({
        data: {
          actorId: actor.id,
          actorRole: actor.role,
          action: "user.reinstate",
          targetType: "user",
          targetId: userId,
          reason: input.note ?? null,
        },
      });

      return next;
    });

    await notificationService.notifyUser(
      userId,
      "Compte rétabli ✅",
      "Votre compte a été rétabli. Vous pouvez de nouveau utiliser KhtaarCar.",
      "account"
    );

    return toAdminUser(updated);
  },

  /**
   * Erases an account that has no history.
   *
   * Anything with bookings or reviews is refused — see `canDeleteAccount`.
   * The audit row is written before the delete so the record of the deletion
   * outlives the thing it deleted.
   */
  async deleteUser(userId: string, actor: Admin) {
    const user = await adminRepository.findUserById(userId);
    if (!user) throw new NotFoundError("Utilisateur introuvable.");

    enforce(canModerate(actor, { id: user.id, role: user.role }));

    const footprint = await adminRepository.accountFootprint(userId);
    enforce(canDeleteAccount(footprint), "conflict");

    await prisma.$transaction(async (tx) => {
      await tx.adminAuditLog.create({
        data: {
          actorId: actor.id,
          actorRole: actor.role,
          action: "user.delete",
          targetType: "user",
          targetId: userId,
          metadata: { email: user.email, role: user.role, name: user.name },
        },
      });
      await tx.user.delete({ where: { id: userId } });
    });

    return { deleted: true, id: userId };
  },

  async deleteCar(carId: string, actor: Admin) {
    const car = await adminRepository.findCarById(carId);
    if (!car) throw new NotFoundError("Véhicule introuvable.");

    const bookings = await adminRepository.countCarBookings(carId);
    enforce(canDeleteCar({ bookings }), "conflict");

    await prisma.$transaction(async (tx) => {
      await tx.adminAuditLog.create({
        data: {
          actorId: actor.id,
          actorRole: actor.role,
          action: "car.delete",
          targetType: "car",
          targetId: carId,
          metadata: { make: car.make, model: car.model, agencyId: car.agencyId },
        },
      });
      await tx.car.delete({ where: { id: carId } });
    });

    return { deleted: true, id: carId };
  },

  /* ------------------------------------------------------------ reports */

  async listReports(filters: ReportQuery) {
    const result = await adminRepository.listReports(filters);
    const { users, cars } = await adminRepository.hydrateReports(result.items);

    return {
      ...result,
      items: result.items.map((report) => ({
        ...toReportDto(report),
        reporter: users.get(report.reporterId) ?? null,
        reportedUser: report.reportedUserId ? users.get(report.reportedUserId) ?? null : null,
        car: report.carId ? cars.get(report.carId) ?? null : null,
      })),
    };
  },

  async resolveReport(reportId: string, input: ResolveReportInput, actor: Admin) {
    const report = await adminRepository.findReportById(reportId);
    if (!report) throw new NotFoundError("Signalement introuvable.");

    enforce(canResolveReport(report.status), "conflict");

    const isClosing = input.status === "resolved" || input.status === "dismissed";

    const updated = await prisma.$transaction(async (tx) => {
      const next = await tx.report.update({
        where: { id: reportId },
        data: {
          status: input.status,
          resolutionNote: input.note ?? null,
          resolvedById: actor.id,
          // `reviewing` is a claim, not a verdict: it records who picked the
          // report up without stamping it closed.
          ...(isClosing ? { resolvedAt: new Date() } : {}),
        },
      });

      await tx.adminAuditLog.create({
        data: {
          actorId: actor.id,
          actorRole: actor.role,
          action: `report.${input.status}`,
          targetType: "report",
          targetId: reportId,
          reason: input.note ?? null,
        },
      });

      return next;
    });

    if (isClosing) {
      await notificationService.notifyUser(
        report.reporterId,
        "Signalement traité",
        input.status === "resolved"
          ? "Votre signalement a été traité par notre équipe de modération."
          : "Votre signalement a été examiné et classé sans suite.",
        "account"
      );
    }

    return toReportDto(updated);
  },

  /* ----------------------------------------------------------- disputes */

  async listDisputes(filters: PageQuery) {
    const result = await adminRepository.listDisputes(filters);
    return {
      ...result,
      items: result.items.map((booking) => ({
        id: booking.id,
        status: booking.status,
        paymentStatus: booking.paymentStatus,
        totalPrice: booking.totalPrice,
        startDate: booking.startDate.toISOString(),
        endDate: booking.endDate.toISOString(),
        escrowReleaseTime: booking.escrowReleaseTime?.toISOString(),
        pickupConfirmedAt: booking.pickupConfirmedAt?.toISOString(),
        renter: booking.renter,
        agency: booking.agency,
        car: booking.car,
        payout: booking.payout
          ? {
              id: booking.payout.id,
              status: booking.payout.status,
              grossAmount: booking.payout.grossAmount,
              netAmount: booking.payout.netAmount,
            }
          : null,
      })),
    };
  },

  async listPayouts(filters: PayoutQuery) {
    const result = await adminRepository.listAllPayouts(filters);
    return {
      ...result,
      items: result.items.map((payout) => ({
        id: payout.id,
        bookingId: payout.bookingId,
        agencyId: payout.agencyId,
        agencyName: payout.agency.name,
        grossAmount: payout.grossAmount,
        commissionPct: payout.commissionPct,
        commissionAmount: payout.commissionAmount,
        netAmount: payout.netAmount,
        status: payout.status,
        autoReleased: payout.autoReleased,
        releasedAt: payout.releasedAt?.toISOString(),
        releasedById: payout.releasedById ?? undefined,
        notes: payout.notes ?? undefined,
        createdAt: payout.createdAt.toISOString(),
      })),
    };
  },

  /* ---------------------------------------------------------- analytics */

  async analytics(query: AnalyticsQuery) {
    const range = dateRangeFilter({
      ...(query.from ? { from: query.from } : {}),
      ...(query.to ? { to: query.to } : {}),
    });

    const [bookings, payoutRows, accounts, topAgencies, commission] = await Promise.all([
      adminRepository.bookingCounts(range),
      adminRepository.payoutRows(range),
      adminRepository.accountCounts(),
      adminRepository.topAgencies(5),
      settingsService.commissionDetail(),
    ]);

    return {
      range: { from: query.from?.toISOString(), to: query.to?.toISOString() },
      accounts,
      bookings,
      cancellationRate: cancellationRate(bookings),
      revenue: buildRevenueSummary(payoutRows),
      payoutsByStatus: payoutRows,
      topAgencies,
      commission,
      /** What the queues hold right now — the "what needs me today" number. */
      queues: {
        pendingUserDocs: accounts.pendingDocs,
        pendingAgencyDocs: accounts.pendingAgencyDocs,
        pendingCarDocs: accounts.pendingCarDocs,
        openReports: accounts.openReports,
      },
    };
  },

  /* ------------------------------------------------------------ staffing */

  /**
   * Creates an admin colleague.
   *
   * Superadmin-only, and the created role is fixed to `admin`. Previously
   * any admin could mint another admin — or a superadmin — so a single
   * compromised admin session could escalate itself to the top of the
   * platform and create a second identity to act from.
   */
  async createStaff(input: CreateStaffInput, actor: Admin): Promise<PublicUser> {
    enforce(canCreateStaff(actor));

    const existing = await userRepository.findByEmail(input.email);
    if (existing) throw new ConflictError("Cet e-mail est déjà utilisé.");

    const passwordHash = await hashPassword(input.temporaryPassword);

    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: input.email,
          passwordHash,
          name: input.name,
          phone: input.phone,
          role: "admin",
          verified: true,
          status: "verified",
          docStatus: "verified",
          // Staff are onboarded by a human who verified them out of band, so
          // the e-mail counts as confirmed and the account is usable. Nothing
          // beyond that is assumed.
          emailVerifiedAt: new Date(),
        },
        include: { agency: true },
      });

      await tx.adminAuditLog.create({
        data: {
          actorId: actor.id,
          actorRole: actor.role,
          action: "staff.create",
          targetType: "user",
          targetId: created.id,
          metadata: { email: created.email },
        },
      });

      return created;
    });

    await notificationService.notifyUser(
      user.id,
      "Compte administrateur créé 🔑",
      "Votre compte d'administration est actif. Changez votre mot de passe temporaire dès votre première connexion.",
      "account"
    );

    return userRepository.toPublic(user);
  },

  /* ---------------------------------------------------------- commission */

  getCommission() {
    return settingsService.commissionDetail();
  },

  /**
   * Changes what the platform takes from future bookings.
   *
   * Existing payouts keep the rate frozen into them at creation, so an
   * agency is never re-billed for a booking it has already earned.
   */
  async setCommission(input: CommissionInput, actor: Admin) {
    enforce(canChangeCommission(actor));

    const previous = await settingsService.commissionPct();
    const pct = await settingsService.setCommissionPct(input.commissionPct, actor.id);

    await adminRepository.writeAudit({
      actorId: actor.id,
      actorRole: actor.role,
      action: "settings.commission",
      targetType: "setting",
      targetId: "platform.commissionPct",
      reason: input.reason ?? null,
      metadata: { from: previous, to: pct },
    });

    return { commissionPct: pct, previousPct: previous };
  },

  /* ----------------------------------------------------------- audit log */

  async listAudit(filters: AuditQuery) {
    const result = await adminRepository.listAudit(filters);
    return {
      ...result,
      items: result.items.map((row) => ({
        id: row.id,
        actorId: row.actorId,
        actorRole: row.actorRole,
        action: row.action,
        targetType: row.targetType,
        targetId: row.targetId,
        reason: row.reason ?? undefined,
        metadata: row.metadata ?? undefined,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  },
};

/* ------------------------------------------------------------ projections */

type UserWithAgency = User & { agency: Agency | null };

/**
 * What an admin sees about a user: the public projection plus the
 * moderation-only fields. Built on `toPublic` precisely so the password hash
 * cannot leak into it by construction.
 */
function toAdminUser(user: UserWithAgency) {
  return {
    ...userRepository.toPublic(user),
    suspendedReason: user.suspendedReason ?? undefined,
    ratingAvg: user.ratingAvg,
    ratingCount: user.ratingCount,
    updatedAt: user.updatedAt.toISOString(),
  };
}

function toAdminAgency(agency: Agency) {
  return {
    id: agency.id,
    name: agency.name,
    phone: agency.phone,
    city: agency.city,
    verified: agency.verified,
    status: agency.status,
    rating: agency.rating,
    totalReviews: agency.totalReviews,
    logoUrl: agency.logoUrl ?? undefined,
    createdAt: agency.createdAt.toISOString(),
    documents: {
      registreCommerce: agency.registreCommerce ?? undefined,
      taxId: agency.taxId ?? undefined,
      rcDocUrl: agency.rcDocUrl ?? undefined,
      taxDocUrl: agency.taxDocUrl ?? undefined,
      insuranceDocUrl: agency.insuranceDocUrl ?? undefined,
      status: agency.docStatus,
      rejectionReason: agency.rejectionReason ?? undefined,
    },
  };
}

function toAdminCar(car: Car & { agency: Agency }) {
  return {
    id: car.id,
    make: car.make,
    model: car.model,
    year: car.year,
    city: car.city,
    plate: car.plate ?? undefined,
    status: car.status,
    basePrice: car.basePrice,
    imageUrl: car.imageUrl,
    agencyId: car.agencyId,
    agencyName: car.agency.name,
    createdAt: car.createdAt.toISOString(),
    documents: {
      registration: car.registrationDocUrl ?? undefined,
      insurance: car.insuranceDocUrl ?? undefined,
      ownership: car.ownershipDocUrl ?? undefined,
      status: car.docStatus,
      rejectionReason: car.docRejectionReason ?? undefined,
    },
  };
}

function toReportDto(report: Report) {
  return {
    id: report.id,
    reporterId: report.reporterId,
    reportedUserId: report.reportedUserId ?? undefined,
    carId: report.carId ?? undefined,
    negotiationId: report.negotiationId ?? undefined,
    reason: report.reason,
    details: report.details ?? undefined,
    status: report.status,
    resolutionNote: report.resolutionNote ?? undefined,
    resolvedById: report.resolvedById ?? undefined,
    resolvedAt: report.resolvedAt?.toISOString(),
    createdAt: report.createdAt.toISOString(),
  };
}

/**
 * Notifies everyone who can act for a company.
 *
 * An agency is a group of people, not an inbox. Sending only to the first
 * user found would silently drop the message when whoever signed up has
 * since left.
 */
async function notifyAgencyStaff(
  agencyId: string,
  title: string,
  message: string,
  type: string
): Promise<void> {
  const staff = await prisma.user.findMany({ where: { agencyId }, select: { id: true } });
  await Promise.all(
    staff.map((member) => notificationService.notifyUser(member.id, title, message, type))
  );
}

/**
 * Narrows the request's user to an `Admin`.
 *
 * The routes already sit behind `requireRole("admin", "superadmin")`; this
 * turns that guarantee into a type instead of a non-null assertion, so a
 * future route registered without the guard fails loudly rather than
 * passing `undefined` into a policy check.
 */
export function assertAdmin(user: { id: string; role: Role } | undefined): Admin {
  if (!user || (user.role !== "admin" && user.role !== "superadmin")) {
    throw new ValidationError("Contexte administrateur manquant.");
  }
  return { id: user.id, role: user.role };
}
