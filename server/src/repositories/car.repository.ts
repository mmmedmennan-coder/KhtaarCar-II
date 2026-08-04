import type { Agency, Car, CarStatus, Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import type { CarQuery } from "../domain/schemas/car.schema";

export type CarWithAgency = Car & { agency: Pick<Agency, "id" | "name" | "city" | "verified" | "rating" | "logoUrl"> };

const includeAgency = {
  agency: {
    select: { id: true, name: true, city: true, verified: true, rating: true, logoUrl: true },
  },
} satisfies Prisma.CarInclude;

function buildWhere(query: CarQuery, statuses: CarStatus[]): Prisma.CarWhereInput {
  const where: Prisma.CarWhereInput = { status: { in: statuses } };

  if (query.city && query.city !== "Toutes les villes") {
    where.city = { equals: query.city, mode: "insensitive" };
  }
  if (query.category && query.category !== "Toutes") {
    where.category = query.category as Prisma.EnumCarCategoryFilter["equals"];
  }
  if (query.transmission) {
    where.transmission = query.transmission as Prisma.EnumTransmissionFilter["equals"];
  }
  if (query.fuel) {
    where.fuel = query.fuel as Prisma.EnumFuelFilter["equals"];
  }
  if (query.minSeats !== undefined) {
    where.seats = { gte: query.minSeats };
  }
  if (query.deliveryOnly) {
    where.deliveryAvailable = true;
  }
  // A renter searching for a rental should also see vehicles listed as BOTH.
  if (query.mode && query.mode !== "ALL") {
    where.mode = query.mode === "RENT" ? { in: ["RENT", "BOTH"] } : { in: ["SELL", "BOTH"] };
  }
  if (query.search) {
    where.OR = [
      { make: { contains: query.search, mode: "insensitive" } },
      { model: { contains: query.search, mode: "insensitive" } },
      { city: { contains: query.search, mode: "insensitive" } },
    ];
  }
  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    where.basePrice = {
      ...(query.minPrice !== undefined ? { gte: query.minPrice } : {}),
      ...(query.maxPrice !== undefined ? { lte: query.maxPrice } : {}),
    };
  }

  return where;
}

function buildOrderBy(sort: CarQuery["sort"]): Prisma.CarOrderByWithRelationInput {
  switch (sort) {
    case "price_asc":
      return { basePrice: "asc" };
    case "price_desc":
      return { basePrice: "desc" };
    case "rating":
      return { rating: "desc" };
    case "recent":
    default:
      return { createdAt: "desc" };
  }
}

export const carRepository = {
  /**
   * Public search. Only published listings, paginated, with a total so the
   * client can render real pagination instead of guessing.
   */
  async search(query: CarQuery): Promise<{ items: CarWithAgency[]; total: number }> {
    const where = buildWhere(query, ["published"]);
    const [items, total] = await Promise.all([
      prisma.car.findMany({
        where,
        include: includeAgency,
        orderBy: buildOrderBy(query.sort),
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.car.count({ where }),
    ]);
    return { items, total };
  },

  findById(id: string): Promise<CarWithAgency | null> {
    return prisma.car.findUnique({ where: { id }, include: includeAgency });
  },

  /** An agency's own fleet, including drafts and archived listings. */
  findByAgency(agencyId: string, status?: CarStatus): Promise<CarWithAgency[]> {
    return prisma.car.findMany({
      where: { agencyId, ...(status ? { status } : {}) },
      include: includeAgency,
      orderBy: { createdAt: "desc" },
    });
  },

  create(data: Prisma.CarCreateInput): Promise<CarWithAgency> {
    return prisma.car.create({ data, include: includeAgency });
  },

  update(id: string, data: Prisma.CarUpdateInput): Promise<CarWithAgency> {
    return prisma.car.update({ where: { id }, data, include: includeAgency });
  },

  delete(id: string): Promise<Car> {
    return prisma.car.delete({ where: { id } });
  },

  countByAgency(agencyId: string): Promise<number> {
    return prisma.car.count({ where: { agencyId } });
  },
};
