import type { Booking, BookingStatus, Car, Prisma, User } from "@prisma/client";
import { prisma } from "../lib/prisma";

export type BookingWithRelations = Booking & {
  car: Car;
  renter: Pick<User, "id" | "name" | "phone">;
};

const include = {
  car: true,
  renter: { select: { id: true, name: true, phone: true } },
} satisfies Prisma.BookingInclude;

/** Statuses that still hold days on a car's calendar. */
export const ACTIVE_BOOKING_STATUSES: BookingStatus[] = [
  "pending",
  "paid_reserved",
  "approved",
  "vehicle_picked_up",
];

export const bookingRepository = {
  findById(id: string): Promise<BookingWithRelations | null> {
    return prisma.booking.findUnique({ where: { id }, include });
  },

  async findForRenter(
    renterId: string,
    filters: { status?: BookingStatus; page: number; pageSize: number }
  ): Promise<{ items: BookingWithRelations[]; total: number }> {
    const where: Prisma.BookingWhereInput = {
      renterId,
      ...(filters.status ? { status: filters.status } : {}),
    };
    return this.paginate(where, filters);
  },

  async findForAgency(
    agencyId: string,
    filters: { status?: BookingStatus; carId?: string; page: number; pageSize: number }
  ): Promise<{ items: BookingWithRelations[]; total: number }> {
    const where: Prisma.BookingWhereInput = {
      agencyId,
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.carId ? { carId: filters.carId } : {}),
    };
    return this.paginate(where, filters);
  },

  async paginate(
    where: Prisma.BookingWhereInput,
    { page, pageSize }: { page: number; pageSize: number }
  ): Promise<{ items: BookingWithRelations[]; total: number }> {
    const [items, total] = await Promise.all([
      prisma.booking.findMany({
        where,
        include,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.booking.count({ where }),
    ]);
    return { items, total };
  },

  create(data: Prisma.BookingCreateInput): Promise<BookingWithRelations> {
    return prisma.booking.create({ data, include });
  },

  update(id: string, data: Prisma.BookingUpdateInput): Promise<BookingWithRelations> {
    return prisma.booking.update({ where: { id }, data, include });
  },

  /**
   * Creates a booking and blocks the days it takes, in one transaction.
   *
   * The car row is locked with `SELECT … FOR UPDATE` before its calendar is
   * read. Under Postgres' default READ COMMITTED isolation a plain read is
   * not enough: two renters racing for the last free week would each see an
   * empty calendar and both succeed. The lock serialises them on that one
   * car — the loser reads the winner's days and is rejected.
   */
  async createReserving(
    data: Prisma.BookingCreateInput,
    carId: string,
    days: readonly string[]
  ): Promise<{ booking: BookingWithRelations } | { conflict: string[] }> {
    return prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ blockedDates: string[] }>>`
        SELECT "blockedDates" FROM "Car" WHERE "id" = ${carId} FOR UPDATE
      `;
      const current = locked[0];
      if (!current) return { conflict: [...days] };

      const blocked = new Set(current.blockedDates);
      const clash = days.filter((day) => blocked.has(day));
      if (clash.length > 0) return { conflict: clash };

      await tx.car.update({
        where: { id: carId },
        data: { blockedDates: [...current.blockedDates, ...days].sort() },
      });

      const booking = await tx.booking.create({ data, include });
      return { booking };
    });
  },

  /** Cancels a booking and hands its days back to the calendar atomically. */
  async updateReleasing(
    id: string,
    data: Prisma.BookingUpdateInput,
    carId: string,
    days: readonly string[]
  ): Promise<BookingWithRelations> {
    return prisma.$transaction(async (tx) => {
      if (days.length > 0) {
        const car = await tx.car.findUnique({ where: { id: carId }, select: { blockedDates: true } });
        if (car) {
          const releasing = new Set(days);
          await tx.car.update({
            where: { id: carId },
            data: { blockedDates: car.blockedDates.filter((d) => !releasing.has(d)) },
          });
        }
      }
      return tx.booking.update({ where: { id }, data, include });
    });
  },

  /** Bookings whose escrow hold is due for automatic release. */
  findEscrowDue(now: Date = new Date()): Promise<BookingWithRelations[]> {
    return prisma.booking.findMany({
      where: {
        paymentStatus: "held_escrow",
        escrowReleaseTime: { lte: now },
        status: { in: ["paid_reserved", "approved", "vehicle_picked_up"] },
      },
      include,
    });
  },

  countForAgency(agencyId: string, status?: BookingStatus): Promise<number> {
    return prisma.booking.count({
      where: { agencyId, ...(status ? { status } : {}) },
    });
  },
};
