import type { Car, Message, Negotiation, NegotiationStatus, Prisma, User } from "@prisma/client";
import { prisma } from "../lib/prisma";

export type NegotiationWithRelations = Negotiation & {
  car: Car & { agency: { id: string; name: string } };
  renter: Pick<User, "id" | "name" | "phone">;
};

const include = {
  car: { include: { agency: { select: { id: true, name: true } } } },
  renter: { select: { id: true, name: true, phone: true } },
} satisfies Prisma.NegotiationInclude;

export const negotiationRepository = {
  findById(id: string): Promise<NegotiationWithRelations | null> {
    return prisma.negotiation.findUnique({ where: { id }, include });
  },

  /** An open negotiation the same renter already has on the same car. */
  findOpenForRenterAndCar(renterId: string, carId: string): Promise<Negotiation | null> {
    return prisma.negotiation.findFirst({
      where: { renterId, carId, status: "open" },
      orderBy: { createdAt: "desc" },
    });
  },

  create(data: Prisma.NegotiationCreateInput): Promise<NegotiationWithRelations> {
    return prisma.negotiation.create({ data, include });
  },

  update(id: string, data: Prisma.NegotiationUpdateInput): Promise<NegotiationWithRelations> {
    return prisma.negotiation.update({ where: { id }, data, include });
  },

  async paginate(
    where: Prisma.NegotiationWhereInput,
    { page, pageSize }: { page: number; pageSize: number }
  ): Promise<{ items: NegotiationWithRelations[]; total: number }> {
    const [items, total] = await Promise.all([
      prisma.negotiation.findMany({
        where,
        include,
        orderBy: { updatedAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.negotiation.count({ where }),
    ]);
    return { items, total };
  },

  findForRenter(
    renterId: string,
    filters: { status?: NegotiationStatus; carId?: string; page: number; pageSize: number }
  ) {
    return this.paginate(
      {
        renterId,
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.carId ? { carId: filters.carId } : {}),
      },
      filters
    );
  },

  findForAgency(
    agencyId: string,
    filters: { status?: NegotiationStatus; carId?: string; page: number; pageSize: number }
  ) {
    return this.paginate(
      {
        agencyId,
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.carId ? { carId: filters.carId } : {}),
      },
      filters
    );
  },
};

export const messageRepository = {
  create(data: Prisma.MessageUncheckedCreateInput): Promise<Message> {
    return prisma.message.create({ data });
  },

  findByNegotiation(negotiationId: string): Promise<Message[]> {
    return prisma.message.findMany({
      where: { negotiationId },
      orderBy: { createdAt: "asc" },
    });
  },

  /**
   * Marks the other party's messages as read.
   * Scoped to messages *not* sent by the reader, so opening your own thread
   * never marks your own messages read and skews the receipt.
   */
  markReadFor(negotiationId: string, readerIds: string[]): Promise<Prisma.BatchPayload> {
    return prisma.message.updateMany({
      where: { negotiationId, readAt: null, senderId: { notIn: readerIds } },
      data: { readAt: new Date() },
    });
  },

  countUnreadFor(negotiationId: string, readerIds: string[]): Promise<number> {
    return prisma.message.count({
      where: { negotiationId, readAt: null, senderId: { notIn: readerIds } },
    });
  },
};

export const moderationRepository = {
  /** True when either party has blocked the other, in either direction. */
  async isBlockedBetween(a: string, b: string): Promise<boolean> {
    const count = await prisma.block.count({
      where: {
        OR: [
          { blockerId: a, blockedId: b },
          { blockerId: b, blockedId: a },
        ],
      },
    });
    return count > 0;
  },

  block(blockerId: string, blockedId: string, reason?: string) {
    return prisma.block.upsert({
      where: { blockerId_blockedId: { blockerId, blockedId } },
      create: { blockerId, blockedId, reason: reason ?? null },
      update: { reason: reason ?? null },
    });
  },

  async unblock(blockerId: string, blockedId: string): Promise<boolean> {
    const { count } = await prisma.block.deleteMany({ where: { blockerId, blockedId } });
    return count > 0;
  },

  listBlocked(blockerId: string) {
    return prisma.block.findMany({ where: { blockerId }, orderBy: { createdAt: "desc" } });
  },

  createReport(data: Prisma.ReportUncheckedCreateInput) {
    return prisma.report.create({ data });
  },

  /** Stops a user filing the same report over and over. */
  countRecentReportsBy(reporterId: string, since: Date): Promise<number> {
    return prisma.report.count({ where: { reporterId, createdAt: { gte: since } } });
  },
};
