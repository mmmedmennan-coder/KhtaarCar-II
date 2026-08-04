import { reviewRepository } from "../repositories/review.repository";
import { prisma } from "../lib/prisma";

function toDto(review: { renter: { name: string } } & Record<string, unknown>) {
  const { renter, ...rest } = review;
  return { ...rest, renterName: renter.name };
}

export const reviewService = {
  async listForCar(carId: string) {
    const reviews = await reviewRepository.findByCar(carId);
    return reviews.map(toDto);
  },

  async create(carId: string, renterId: string, rating: number, text: string) {
    const review = await reviewRepository.create(carId, renterId, rating, text);

    const agg = await reviewRepository.aggregateForCar(carId);
    await prisma.car.update({
      where: { id: carId },
      data: {
        rating: Number((agg._avg.rating ?? 0).toFixed(1)),
        reviewsCount: agg._count.rating,
      },
    });

    return toDto(review);
  },
};
