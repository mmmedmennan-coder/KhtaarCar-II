/**
 * Integration test bootstrap.
 *
 * Runs once per test file (Vitest `setupFiles`) before any spec executes:
 *  1. points the process at the dedicated test database,
 *  2. pushes the Prisma schema onto it (idempotent),
 *  3. truncates every table before each test so specs are order-independent.
 *
 * Requires a reachable Postgres. Set DATABASE_URL_TEST to override the default.
 */
import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, beforeEach } from "vitest";

const TEST_DATABASE_URL =
  process.env.DATABASE_URL_TEST ??
  "postgresql://postgres:postgres@localhost:5432/khtaarcar_test";

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.JWT_ACCESS_SECRET ??= "test-access-secret-that-is-at-least-32-chars-long";
process.env.JWT_REFRESH_SECRET ??= "test-refresh-secret-that-is-different-and-32-chars";
process.env.CORS_ORIGIN ??= "http://localhost:5173";
// Imports are evaluated before any test module body, and `lib/env` freezes
// its values on first import, so this has to be set here rather than in a spec.
process.env.CRON_SECRET ??= "test-cron-secret";
// Rate limiters are disabled in tests: a suite that legitimately makes 30
// login attempts must not start failing with 429 halfway through.
process.env.DISABLE_RATE_LIMIT = "true";

let prisma: import("@prisma/client").PrismaClient;

/** Tables are truncated in one statement so FK order never matters. */
async function truncateAll() {
  const rows = await prisma.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename NOT LIKE '_prisma%'
  `;
  if (rows.length === 0) return;
  const list = rows.map((r) => `"public"."${r.tablename}"`).join(", ");
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

beforeAll(async () => {
  // `db push` keeps the test schema in sync without needing a migration
  // history — migrations are still the source of truth for real deploys.
  execFileSync(
    "npx",
    ["prisma", "db", "push", "--skip-generate", "--accept-data-loss"],
    { env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL }, stdio: "pipe" }
  );

  const { PrismaClient } = await import("@prisma/client");
  prisma = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
  await prisma.$connect();
});

beforeEach(async () => {
  await truncateAll();
});

afterAll(async () => {
  await prisma?.$disconnect();
});
