import { prisma } from "../lib/prisma";
import type { Prisma } from "@prisma/client";

export const bookingRepository = {
  findForRenter(renterId: string) {
    return prisma.booking.findMany({
      where: { renterId },
      include: { car: true },
      orderBy: { createdAt: "desc" },
    });
  },

  findForAgency(agencyId: string) {
    return prisma.booking.findMany({
      where: { agencyId },
      include: { car: true },
      orderBy: { createdAt: "desc" },
    });
  },

  findById(id: string) {
    return prisma.booking.findUnique({ where: { id }, include: { car: true } });
  },

  create(data: Prisma.BookingCreateInput) {
    return prisma.booking.create({ data, include: { car: true } });
  },

  update(id: string, data: Prisma.BookingUpdateInput) {
    return prisma.booking.update({ where: { id }, data, include: { car: true } });
  },
};
