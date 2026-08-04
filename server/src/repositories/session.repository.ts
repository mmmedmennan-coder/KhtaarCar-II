import type { Prisma, RefreshToken } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { hashToken } from "../lib/tokens";

/**
 * Persistence for refresh-token sessions.
 *
 * Only hashes are ever written; the plaintext token exists solely in the
 * response to the client. That way a database dump does not hand an attacker
 * a set of live 30-day sessions.
 */
export const sessionRepository = {
  create(data: {
    userId: string;
    token: string;
    expiresAt: Date;
    userAgent?: string | null;
    ip?: string | null;
  }): Promise<RefreshToken> {
    return prisma.refreshToken.create({
      data: {
        userId: data.userId,
        tokenHash: hashToken(data.token),
        expiresAt: data.expiresAt,
        userAgent: data.userAgent ?? null,
        ip: data.ip ?? null,
      },
    });
  },

  findByToken(token: string): Promise<RefreshToken | null> {
    return prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(token) } });
  },

  /** Marks a token as rotated, pointing at the row that replaced it. */
  markRotated(id: string, replacedById: string): Promise<RefreshToken> {
    return prisma.refreshToken.update({
      where: { id },
      data: { revokedAt: new Date(), replacedById },
    });
  },

  revoke(id: string): Promise<RefreshToken> {
    return prisma.refreshToken.update({ where: { id }, data: { revokedAt: new Date() } });
  },

  /** Kills every live session for a user — logout-everywhere, or a breach. */
  revokeAllForUser(userId: string): Promise<Prisma.BatchPayload> {
    return prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  },

  listActiveForUser(userId: string): Promise<RefreshToken[]> {
    return prisma.refreshToken.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
    });
  },

  /** Housekeeping: drop rows that can no longer authenticate anything. */
  deleteExpired(before: Date = new Date()): Promise<Prisma.BatchPayload> {
    return prisma.refreshToken.deleteMany({ where: { expiresAt: { lt: before } } });
  },
};
