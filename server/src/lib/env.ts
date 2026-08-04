import "dotenv/config";
import { z } from "zod";

/**
 * All environment variables the server depends on, validated once at boot.
 * Fail fast: if something required is missing/malformed, the process
 * refuses to start rather than failing unpredictably at request time.
 */
const booleanish = z
  .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
  .transform((v) => v === true || v === "true" || v === "1");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  JWT_ACCESS_SECRET: z.string().min(32, "JWT_ACCESS_SECRET must be at least 32 characters"),
  JWT_REFRESH_SECRET: z.string().min(32, "JWT_REFRESH_SECRET must be at least 32 characters"),
  JWT_ACCESS_TTL: z.string().default("15m"),
  JWT_REFRESH_TTL: z.string().default("30d"),
  GEMINI_API_KEY: z.string().optional(),
  APP_URL: z.string().optional(),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  /** Platform commission taken from every released payout, as a percentage. */
  PLATFORM_COMMISSION_PCT: z.coerce.number().min(0).max(50).default(12),
  /** Secret required by the cron endpoints that drive escrow auto-release. */
  CRON_SECRET: z.string().optional(),
  /** Escape hatch for tests, which hammer single endpoints from one IP. */
  DISABLE_RATE_LIMIT: booleanish.default(false),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error("❌ Invalid environment configuration:");
  // eslint-disable-next-line no-console
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === "production";
export const isTest = env.NODE_ENV === "test";
