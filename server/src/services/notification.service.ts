import { prisma } from "../lib/prisma";

export const notificationService = {
  async notifyUser(userId: string, title: string, message: string, type: string) {
    return prisma.notification.create({ data: { userId, title, message, type } });
  },

  /** Notifies every user account attached to an agency (owner + staff). */
  async notifyAgency(agencyId: string, title: string, message: string, type: string) {
    const staff = await prisma.user.findMany({ where: { agencyId }, select: { id: true } });
    if (staff.length === 0) return;
    await prisma.notification.createMany({
      data: staff.map((s) => ({ userId: s.id, title, message, type })),
    });
  },

  async listForUser(userId: string) {
    return prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
  },

  async markAllRead(userId: string) {
    await prisma.notification.updateMany({ where: { userId, read: false }, data: { read: true } });
  },
};
