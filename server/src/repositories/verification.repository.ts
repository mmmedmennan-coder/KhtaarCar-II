import type { Prisma, VerificationChannel, VerificationCode, VerificationPurpose } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { hashToken } from "../lib/tokens";

export const verificationRepository = {
  create(data: {
    userId: string;
    channel: VerificationChannel;
    purpose: VerificationPurpose;
    destination: string;
    code: string;
    expiresAt: Date;
  }): Promise<VerificationCode> {
    return prisma.verificationCode.create({
      data: {
        userId: data.userId,
        channel: data.channel,
        purpose: data.purpose,
        destination: data.destination,
        codeHash: hashToken(data.code),
        expiresAt: data.expiresAt,
      },
    });
  },

  /**
   * The newest code still in play for this user/channel/purpose.
   * Consumed and expired rows are excluded so a stale code can never be
   * reused, and only the newest is returned so re-requesting a code
   * implicitly supersedes the previous one.
   */
  findActive(
    userId: string,
    channel: VerificationChannel,
    purpose: VerificationPurpose
  ): Promise<VerificationCode | null> {
    return prisma.verificationCode.findFirst({
      where: { userId, channel, purpose, consumedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
    });
  },

  consume(id: string): Promise<VerificationCode> {
    return prisma.verificationCode.update({ where: { id }, data: { consumedAt: new Date() } });
  },

  incrementAttempts(id: string): Promise<VerificationCode> {
    return prisma.verificationCode.update({ where: { id }, data: { attempts: { increment: 1 } } });
  },

  /** Invalidates outstanding codes — called before issuing a fresh one. */
  consumeAllActive(
    userId: string,
    channel: VerificationChannel,
    purpose: VerificationPurpose
  ): Promise<Prisma.BatchPayload> {
    return prisma.verificationCode.updateMany({
      where: { userId, channel, purpose, consumedAt: null },
      data: { consumedAt: new Date() },
    });
  },

  /** How many codes this user was sent since `since` — the send-rate guard. */
  countSince(userId: string, purpose: VerificationPurpose, since: Date): Promise<number> {
    return prisma.verificationCode.count({
      where: { userId, purpose, createdAt: { gte: since } },
    });
  },

  deleteExpired(before: Date = new Date()): Promise<Prisma.BatchPayload> {
    return prisma.verificationCode.deleteMany({ where: { expiresAt: { lt: before } } });
  },
};
