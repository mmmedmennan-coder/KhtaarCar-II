import { PrismaClient } from "@prisma/client";
import { isProd, isTest } from "./env";

/**
 * A single shared Prisma client instance.
 *
 * In dev, tsx/vite-driven restarts can otherwise spawn a new PrismaClient
 * (and a new connection pool) on every reload. Stashing it on `globalThis`
 * avoids exhausting Postgres connections during local development.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    // Query logging is invaluable in dev and pure noise in tests, where
    // hundreds of statements would bury the actual assertion output.
    log: isProd || isTest ? ["error", "warn"] : ["error", "warn", "query"],
  });

if (!isProd) {
  globalForPrisma.prisma = prisma;
}
