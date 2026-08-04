import { prisma } from "../lib/prisma";
import type { Prisma } from "@prisma/client";
import type { CarQuery } from "../domain/schemas/car.schema";

export const carRepository = {
  findMany(query: CarQuery) {
    const where: Prisma.CarWhereInput = {};

    if (query.city && query.city !== "Toutes les villes") {
      where.city = { equals: query.city, mode: "insensitive" };
    }
    if (query.category && query.category !== "Toutes") {
      where.category = query.category as Prisma.EnumCarCategoryFilter["equals"];
    }
    if (query.transmission) {
      where.transmission = query.transmission as Prisma.EnumTransmissionFilter["equals"];
    }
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

    return prisma.car.findMany({
      where,
      include: { agency: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    });
  },

  findById(id: string) {
    return prisma.car.findUnique({
      where: { id },
      include: { agency: { select: { name: true } } },
    });
  },

  create(data: Prisma.CarCreateInput) {
    return prisma.car.create({ data, include: { agency: { select: { name: true } } } });
  },

  delete(id: string) {
    return prisma.car.delete({ where: { id } });
  },
};
