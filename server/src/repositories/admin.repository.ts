import type {
  AccountStatus,
  Agency,
  AdminAuditLog,
  BookingStatus,
  Car,
  DocumentStatus,
  Prisma,
  Report,
  ReportStatus,
  Role,
  User,
} from "@prisma/client";
import { prisma } from "../lib/prisma";
import {
  BOOKING_STATUSES,
  PAYOUT_STATUSES,
  densify,
  type PayoutRow,
} from "../services/admin-analytics";

export interface Page {
  page: number;
  pageSize: number;
}

export interface Paged<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

function paginate<T>(items: T[], total: number, { page, pageSize }: Page): Paged<T> {
  return {
    items,
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

function skipTake({ page, pageSize }: Page) {
  return { skip: (page - 1) * pageSize, take: pageSize };
}

/**
 * Free-text search across the fields an admin actually types into a search
 * box. Case-insensitive, and absent when the query is blank so the filter
 * does not degenerate into `contains: ""` (which matches everything but
 * still costs a scan).
 */
function textSearch(q: string | undefined): Prisma.UserWhereInput | undefined {
  const term = q?.trim();
  if (!term) return undefined;
  return {
    OR: [
      { name: { contains: term, mode: "insensitive" } },
      { email: { contains: term, mode: "insensitive" } },
      { phone: { contains: term } },
    ],
  };
}

export const adminRepository = {
  /* -------------------------------------------------------------- users */

  async listUsers(
    filters: {
      role?: Role;
      status?: AccountStatus;
      docStatus?: DocumentStatus;
      q?: string;
    } & Page
  ): Promise<Paged<User & { agency: Agency | null }>> {
    const search = textSearch(filters.q);
    const where: Prisma.UserWhereInput = {
      ...(filters.role ? { role: filters.role } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.docStatus ? { docStatus: filters.docStatus } : {}),
      ...(search ?? {}),
    };

    const [items, total] = await Promise.all([
      prisma.user.findMany({
        where,
        include: { agency: true },
        orderBy: { createdAt: "desc" },
        ...skipTake(filters),
      }),
      prisma.user.count({ where }),
    ]);

    return paginate(items, total, filters);
  },

  findUserById(id: string) {
    return prisma.user.findUnique({ where: { id }, include: { agency: true } });
  },

  /** Whether an account has history that makes deletion destructive. */
  async accountFootprint(userId: string): Promise<{ bookings: number; reviews: number }> {
    const [bookings, reviews] = await Promise.all([
      prisma.booking.count({ where: { renterId: userId } }),
      prisma.review.count({ where: { OR: [{ renterId: userId }, { subjectUserId: userId }] } }),
    ]);
    return { bookings, reviews };
  },

  countByRole(role: Role): Promise<number> {
    return prisma.user.count({ where: { role } });
  },

  /* ----------------------------------------------------------- agencies */

  async listAgencies(
    filters: { status?: AccountStatus; docStatus?: DocumentStatus; q?: string } & Page
  ): Promise<Paged<Agency & { _count: { cars: number; bookings: number } }>> {
    const term = filters.q?.trim();
    const where: Prisma.AgencyWhereInput = {
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.docStatus ? { docStatus: filters.docStatus } : {}),
      ...(term
        ? {
            OR: [
              { name: { contains: term, mode: "insensitive" } },
              { city: { contains: term, mode: "insensitive" } },
              { registreCommerce: { contains: term, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.agency.findMany({
        where,
        include: { _count: { select: { cars: true, bookings: true } } },
        orderBy: { createdAt: "desc" },
        ...skipTake(filters),
      }),
      prisma.agency.count({ where }),
    ]);

    return paginate(items, total, filters);
  },

  findAgencyById(id: string): Promise<Agency | null> {
    return prisma.agency.findUnique({ where: { id } });
  },

  updateAgency(id: string, data: Prisma.AgencyUpdateInput): Promise<Agency> {
    return prisma.agency.update({ where: { id }, data });
  },

  /* ----------------------------------------------------------- vehicles */

  async listCars(
    filters: { docStatus?: DocumentStatus; agencyId?: string; q?: string } & Page
  ): Promise<Paged<Car & { agency: Agency }>> {
    const term = filters.q?.trim();
    const where: Prisma.CarWhereInput = {
      ...(filters.docStatus ? { docStatus: filters.docStatus } : {}),
      ...(filters.agencyId ? { agencyId: filters.agencyId } : {}),
      ...(term
        ? {
            OR: [
              { make: { contains: term, mode: "insensitive" } },
              { model: { contains: term, mode: "insensitive" } },
              { plate: { contains: term, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.car.findMany({
        where,
        include: { agency: true },
        orderBy: { createdAt: "desc" },
        ...skipTake(filters),
      }),
      prisma.car.count({ where }),
    ]);

    return paginate(items, total, filters);
  },

  findCarById(id: string) {
    return prisma.car.findUnique({ where: { id }, include: { agency: true } });
  },

  countCarBookings(carId: string): Promise<number> {
    return prisma.booking.count({ where: { carId } });
  },

  /* ------------------------------------------------------------ reports */

  async listReports(
    filters: { status?: ReportStatus } & Page
  ): Promise<Paged<Report>> {
    const where: Prisma.ReportWhereInput = filters.status ? { status: filters.status } : {};

    const [items, total] = await Promise.all([
      prisma.report.findMany({
        where,
        // Oldest first: a moderation queue is worked front to back, and the
        // report that has been waiting longest is the one to answer next.
        orderBy: { createdAt: "asc" },
        ...skipTake(filters),
      }),
      prisma.report.count({ where }),
    ]);

    return paginate(items, total, filters);
  },

  findReportById(id: string): Promise<Report | null> {
    return prisma.report.findUnique({ where: { id } });
  },

  updateReport(id: string, data: Prisma.ReportUpdateInput): Promise<Report> {
    return prisma.report.update({ where: { id }, data });
  },

  /**
   * Names for the ids a report points at, fetched in one round trip.
   *
   * A moderation queue showing bare cuids is unusable; resolving them per
   * row would be a query per report.
   */
  async hydrateReports(reports: readonly Report[]) {
    const userIds = new Set<string>();
    const carIds = new Set<string>();
    for (const r of reports) {
      userIds.add(r.reporterId);
      if (r.reportedUserId) userIds.add(r.reportedUserId);
      if (r.carId) carIds.add(r.carId);
    }

    const [users, cars] = await Promise.all([
      userIds.size
        ? prisma.user.findMany({
            where: { id: { in: [...userIds] } },
            select: { id: true, name: true, email: true, role: true, status: true },
          })
        : Promise.resolve([]),
      carIds.size
        ? prisma.car.findMany({
            where: { id: { in: [...carIds] } },
            select: { id: true, make: true, model: true, agencyId: true },
          })
        : Promise.resolve([]),
    ]);

    return {
      users: new Map(users.map((u) => [u.id, u])),
      cars: new Map(cars.map((c) => [c.id, c])),
    };
  },

  /* ---------------------------------------------------------- analytics */

  async bookingCounts(range: { gte?: Date; lte?: Date }) {
    const where: Prisma.BookingWhereInput = Object.keys(range).length
      ? { createdAt: range }
      : {};

    const grouped = await prisma.booking.groupBy({
      by: ["status"],
      where,
      _count: { _all: true },
      _sum: { totalPrice: true },
    });

    return densify(
      BOOKING_STATUSES,
      grouped.map((row) => ({
        status: row.status,
        count: row._count._all,
        amount: row._sum.totalPrice ?? 0,
      }))
    );
  },

  async payoutRows(range: { gte?: Date; lte?: Date }): Promise<PayoutRow[]> {
    const where: Prisma.PayoutWhereInput = Object.keys(range).length ? { createdAt: range } : {};

    const grouped = await prisma.payout.groupBy({
      by: ["status"],
      where,
      _count: { _all: true },
      _sum: { grossAmount: true, commissionAmount: true, netAmount: true },
    });

    // Every status is emitted, including the ones with no rows, so the
    // dashboard renders a zero rather than dropping a card.
    const byStatus = new Map(grouped.map((row) => [row.status, row]));

    return PAYOUT_STATUSES.map((status) => {
      const row = byStatus.get(status);
      return {
        status,
        count: row?._count._all ?? 0,
        gross: row?._sum.grossAmount ?? 0,
        commission: row?._sum.commissionAmount ?? 0,
        net: row?._sum.netAmount ?? 0,
      };
    });
  },

  async accountCounts() {
    const [byRole, byStatus, pendingDocs, agencies, pendingAgencyDocs, pendingCarDocs, openReports] =
      await Promise.all([
        prisma.user.groupBy({ by: ["role"], _count: { _all: true } }),
        prisma.user.groupBy({ by: ["status"], _count: { _all: true } }),
        prisma.user.count({ where: { docStatus: "pending" } }),
        prisma.agency.count(),
        prisma.agency.count({ where: { docStatus: "pending" } }),
        prisma.car.count({ where: { docStatus: "pending" } }),
        prisma.report.count({ where: { status: { in: ["open", "reviewing"] } } }),
      ]);

    const roles: Record<string, number> = {};
    for (const row of byRole) roles[row.role] = row._count._all;

    const statuses: Record<string, number> = {};
    for (const row of byStatus) statuses[row.status] = row._count._all;

    return { roles, statuses, pendingDocs, agencies, pendingAgencyDocs, pendingCarDocs, openReports };
  },

  /** The agencies driving the most released revenue, for the dashboard. */
  async topAgencies(limit: number) {
    const grouped = await prisma.payout.groupBy({
      by: ["agencyId"],
      where: { status: { in: ["pending", "released"] } },
      _sum: { grossAmount: true, commissionAmount: true },
      _count: { _all: true },
      orderBy: { _sum: { grossAmount: "desc" } },
      take: limit,
    });

    if (grouped.length === 0) return [];

    const agencies = await prisma.agency.findMany({
      where: { id: { in: grouped.map((g) => g.agencyId) } },
      select: { id: true, name: true, city: true, rating: true },
    });
    const byId = new Map(agencies.map((a) => [a.id, a]));

    return grouped.map((row) => ({
      agencyId: row.agencyId,
      name: byId.get(row.agencyId)?.name ?? "Agence supprimée",
      city: byId.get(row.agencyId)?.city ?? "",
      rating: byId.get(row.agencyId)?.rating ?? 0,
      bookings: row._count._all,
      gross: row._sum.grossAmount ?? 0,
      commission: row._sum.commissionAmount ?? 0,
    }));
  },

  /* --------------------------------------------------------- audit log */

  writeAudit(data: {
    actorId: string;
    actorRole: Role;
    action: string;
    targetType: string;
    targetId: string;
    reason?: string | null;
    metadata?: Prisma.InputJsonValue;
  }): Promise<AdminAuditLog> {
    return prisma.adminAuditLog.create({
      data: {
        actorId: data.actorId,
        actorRole: data.actorRole,
        action: data.action,
        targetType: data.targetType,
        targetId: data.targetId,
        reason: data.reason ?? null,
        ...(data.metadata !== undefined ? { metadata: data.metadata } : {}),
      },
    });
  },

  async listAudit(
    filters: { actorId?: string; targetId?: string; action?: string } & Page
  ): Promise<Paged<AdminAuditLog>> {
    const where: Prisma.AdminAuditLogWhereInput = {
      ...(filters.actorId ? { actorId: filters.actorId } : {}),
      ...(filters.targetId ? { targetId: filters.targetId } : {}),
      ...(filters.action ? { action: filters.action } : {}),
    };

    const [items, total] = await Promise.all([
      prisma.adminAuditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        ...skipTake(filters),
      }),
      prisma.adminAuditLog.count({ where }),
    ]);

    return paginate(items, total, filters);
  },

  /* ----------------------------------------------------------- settings */

  findSetting(key: string) {
    return prisma.platformSetting.findUnique({ where: { key } });
  },

  upsertSetting(key: string, value: Prisma.InputJsonValue, updatedById: string) {
    return prisma.platformSetting.upsert({
      where: { key },
      create: { key, value, updatedById },
      update: { value, updatedById },
    });
  },

  /* ------------------------------------------------------------ payouts */

  async listAllPayouts(filters: { status?: "pending" | "released" | "failed" | "reversed" } & Page) {
    const where: Prisma.PayoutWhereInput = filters.status ? { status: filters.status } : {};

    const [items, total] = await Promise.all([
      prisma.payout.findMany({
        where,
        include: {
          agency: { select: { id: true, name: true } },
          booking: { select: { id: true, startDate: true, endDate: true, status: true } },
        },
        orderBy: { createdAt: "desc" },
        ...skipTake(filters),
      }),
      prisma.payout.count({ where }),
    ]);

    return paginate(items, total, filters);
  },

  /** Bookings an admin is arbitrating: held money with a dispute attached. */
  async listDisputes(filters: Page) {
    const where: Prisma.BookingWhereInput = {
      paymentStatus: "held_escrow",
      status: { in: ["paid_reserved", "approved", "vehicle_picked_up"] satisfies BookingStatus[] },
    };

    const [items, total] = await Promise.all([
      prisma.booking.findMany({
        where,
        include: {
          renter: { select: { id: true, name: true, email: true } },
          agency: { select: { id: true, name: true } },
          car: { select: { id: true, make: true, model: true } },
          payout: true,
        },
        orderBy: { createdAt: "asc" },
        ...skipTake(filters),
      }),
      prisma.booking.count({ where }),
    ]);

    return paginate(items, total, filters);
  },
};
