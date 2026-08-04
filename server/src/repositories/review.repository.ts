import { prisma } from "../lib/prisma";

export const reviewRepository = {
  findByCar(carId: string) {
    return prisma.review.findMany({
      where: { carId },
      include: { renter: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    });
  },

  create(carId: string, renterId: string, rating: number, text: string) {
    return prisma.review.create({
      data: { carId, renterId, rating, text },
      include: { renter: { select: { name: true } } },
    });
  },

  aggregateForCar(carId: string) {
    return prisma.review.aggregate({
      where: { carId },
      _avg: { rating: true },
      _count: { rating: true },
    });
  },
};
