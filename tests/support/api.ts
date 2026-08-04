/**
 * Shared helpers for integration specs: one Express instance, a supertest
 * agent, and factories that create the actors (renter / agency / admin) a
 * spec needs without every file re-implementing the signup dance.
 */
import request from "supertest";
import type { Express } from "express";
import type { PrismaClient, Role } from "@prisma/client";
import { createApp } from "../../server/src/app";
import { prisma } from "../../server/src/lib/prisma";
import { hashPassword } from "../../server/src/lib/password";
import { signAccessToken } from "../../server/src/lib/jwt";

let cachedApp: Express | null = null;

export function app(): Express {
  cachedApp ??= createApp();
  return cachedApp;
}

export function agent() {
  return request(app());
}

export const db: PrismaClient = prisma;

export const DEFAULT_PASSWORD = "Passw0rd!";

export interface TestActor {
  id: string;
  email: string;
  password: string;
  role: Role;
  agencyId: string | null;
  token: string;
  /** Ready-made `Authorization` header for supertest `.set(...)`. */
  auth: { Authorization: string };
}

let sequence = 0;
function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}-${sequence}-${Date.now()}@khtaarcar.test`;
}

/** Creates an agency row directly — cheaper than driving the admin flow. */
export async function createAgency(overrides: Partial<{ name: string; city: string; verified: boolean }> = {}) {
  return db.agency.create({
    data: {
      name: overrides.name ?? "Agence Test",
      phone: "+212600000000",
      city: overrides.city ?? "Casablanca",
      verified: overrides.verified ?? true,
    },
  });
}

/**
 * Creates a user straight in the database with a valid access token.
 * Bypassing /register on purpose: specs that need "an admin" shouldn't
 * depend on the (deliberately closed) admin signup path.
 */
export async function createActor(
  role: Role = "renter",
  overrides: Partial<{ email: string; password: string; agencyId: string; verified: boolean; name: string }> = {}
): Promise<TestActor> {
  const password = overrides.password ?? DEFAULT_PASSWORD;
  const email = overrides.email ?? uniqueEmail(role);

  let agencyId = overrides.agencyId ?? null;
  if (role === "agency" && !agencyId) {
    agencyId = (await createAgency()).id;
  }

  const user = await db.user.create({
    data: {
      email,
      passwordHash: await hashPassword(password),
      name: overrides.name ?? `Test ${role}`,
      phone: "+212600000001",
      role,
      agencyId,
      verified: overrides.verified ?? true,
    },
  });

  const token = signAccessToken({ sub: user.id, role: user.role, agencyId: user.agencyId });

  return {
    id: user.id,
    email,
    password,
    role,
    agencyId: user.agencyId,
    token,
    auth: { Authorization: `Bearer ${token}` },
  };
}

/** Convenience: an agency actor plus a car it owns. */
export async function createCar(
  agencyId: string,
  overrides: Partial<{ basePrice: number; minPrice: number; city: string; mode: "RENT" | "SELL" | "BOTH" }> = {}
) {
  return db.car.create({
    data: {
      make: "Dacia",
      model: "Duster",
      year: 2023,
      category: "SUV",
      transmission: "Manual",
      fuel: "Diesel",
      seats: 5,
      city: overrides.city ?? "Casablanca",
      agencyId,
      basePrice: overrides.basePrice ?? 400,
      minPrice: overrides.minPrice ?? 300,
      imageUrl: "https://cdn.khtaarcar.test/duster.jpg",
      images: [],
      features: ["Climatisation"],
      mode: overrides.mode ?? "RENT",
      blockedDates: [],
    },
  });
}

/** ISO date `n` days from now, at midnight UTC — stable across test runs. */
export function daysFromNow(n: number): string {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString();
}
