import type { Payout, PayoutStatus, Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";

export const payoutRepository = {
  findByBookingId(bookingId: string): Promise<Payout | null> {
    return prisma.payout.findUnique({ where: { bookingId } });
  },

  findById(id: string): Promise<Payout | null> {
    return prisma.payout.findUnique({ where: { id } });
  },

  create(data: Prisma.PayoutCreateInput): Promise<Payout> {
    return prisma.payout.create({ data });
  },

  update(id: string, data: Prisma.PayoutUpdateInput): Promise<Payout> {
    return prisma.payout.update({ where: { id } , data });
  },

  async listForAgency(
    agencyId: string,
    filters: { status?: PayoutStatus; page: number; pageSize: number }
  ): Promise<{ items: Payout[]; total: number }> {
    const where: Prisma.PayoutWhereInput = {
      agencyId,
      ...(filters.status ? { status: filters.status } : {}),
    };

    const [items, total] = await Promise.all([
      prisma.payout.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (filters.page - 1) * filters.pageSize,
        take: filters.pageSize,
      }),
      prisma.payout.count({ where }),
    ]);
    return { items, total };
  },

  /**
   * Earnings roll-up for an agency dashboard.
   * `pending` is money already earned but still held; `released` is money
   * actually paid out. Keeping them apart matters — an agency planning
   * against funds that are still in escrow is planning against nothing.
   */
  async summariseForAgency(agencyId: string) {
    const grouped = await prisma.payout.groupBy({
      by: ["status"],
      where: { agencyId },
      _sum: { grossAmount: true, commissionAmount: true, netAmount: true },
      _count: { _all: true },
    });

    const empty = { count: 0, gross: 0, commission: 0, net: 0 };
    const summary: Record<"pending" | "released" | "reversed" | "failed", typeof empty> = {
      pending: { ...empty },
      released: { ...empty },
      reversed: { ...empty },
      failed: { ...empty },
    };

    for (const row of grouped) {
      summary[row.status] = {
        count: row._count._all,
        gross: row._sum.grossAmount ?? 0,
        commission: row._sum.commissionAmount ?? 0,
        net: row._sum.netAmount ?? 0,
      };
    }

    return summary;
  },
};
