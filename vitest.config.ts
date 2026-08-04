import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const root = path.resolve(__dirname);

/**
 * Three test projects, deliberately separated because they have very
 * different costs and prerequisites:
 *
 *  - `unit`        pure logic (pricing, policies, guards, mappers). No DB, no DOM.
 *  - `web`         React component/hook tests in jsdom with fetch stubbed.
 *  - `integration` the real Express app over supertest against a real Postgres
 *                  test database. Slower, run last, needs DATABASE_URL_TEST.
 */
export default defineConfig({
  resolve: {
    alias: { "@": root },
  },
  test: {
    projects: [
      {
        plugins: [],
        resolve: { alias: { "@": root } },
        test: {
          name: "unit",
          environment: "node",
          include: ["tests/unit/**/*.test.ts"],
          setupFiles: ["tests/support/unit-setup.ts"],
          globals: true,
        },
      },
      {
        plugins: [react()],
        resolve: { alias: { "@": root } },
        test: {
          name: "web",
          environment: "jsdom",
          include: ["tests/web/**/*.test.{ts,tsx}"],
          setupFiles: ["tests/support/web-setup.ts"],
          globals: true,
        },
      },
      {
        plugins: [],
        resolve: { alias: { "@": root } },
        test: {
          name: "integration",
          environment: "node",
          include: ["tests/integration/**/*.test.ts"],
          setupFiles: ["tests/support/integration-setup.ts"],
          globals: true,
          // Integration specs share one Postgres database and truncate
          // between tests, so they must all run in a single worker.
          pool: "forks",
          poolOptions: { forks: { singleFork: true } },
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
