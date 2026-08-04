import { prisma } from "../lib/prisma";
import type { Prisma } from "@prisma/client";

export const negotiationRepository = {
  findById(id: string) {
    return prisma.negotiation.findUnique({
      where: { id },
      include: { car: { include: { agency: { select: { name: true } } } } },
    });
  },

  create(data: Prisma.NegotiationCreateInput) {
    return prisma.negotiation.create({
      data,
      include: { car: { include: { agency: { select: { name: true } } } } },
    });
  },

  update(id: string, data: Prisma.NegotiationUpdateInput) {
    return prisma.negotiation.update({
      where: { id },
      data,
      include: { car: { include: { agency: { select: { name: true } } } } },
    });
  },
};

export const messageRepository = {
  findByNegotiation(negotiationId: string) {
    return prisma.message.findMany({ where: { negotiationId }, orderBy: { createdAt: "asc" } });
  },

  create(data: Prisma.MessageUncheckedCreateInput) {
    return prisma.message.create({ data });
  },
};
