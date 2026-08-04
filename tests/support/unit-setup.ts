/**
 * Unit specs may import server modules that pull in `lib/env`, which
 * fail-fast exits the process when required variables are missing. Unit
 * tests never touch the database or sign real tokens for a real deployment,
 * so safe placeholders keep them runnable on a bare CI box with no .env.
 */
process.env.NODE_ENV = "test";
process.env.DATABASE_URL ??= "postgresql://postgres:postgres@localhost:5432/khtaarcar_test";
process.env.JWT_ACCESS_SECRET ??= "unit-access-secret-that-is-at-least-32-chars!!";
process.env.JWT_REFRESH_SECRET ??= "unit-refresh-secret-that-is-different-32-chars!";
process.env.CORS_ORIGIN ??= "http://localhost:5173";
process.env.DISABLE_RATE_LIMIT = "true";
