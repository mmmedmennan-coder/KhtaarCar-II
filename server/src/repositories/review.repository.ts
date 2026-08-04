import type { Prisma, Review, ReviewDirection, User } from "@prisma/client";
import { prisma } from "../lib/prisma";

export type ReviewWithAuthor = Review & { renter: Pick<User, "id" | "name"> };

const include = {
  renter: { select: { id: true, name: true } },
} satisfies Prisma.ReviewInclude;

export const reviewRepository = {
  findById(id: string): Promise<ReviewWithAuthor | null> {
    return prisma.review.findUnique({ where: { id }, include });
  },

  findForBooking(bookingId: string, direction: ReviewDirection): Promise<Review | null> {
    return prisma.review.findUnique({
      where: { bookingId_direction: { bookingId, direction } },
    });
  },

  create(data: Prisma.ReviewUncheckedCreateInput): Promise<ReviewWithAuthor> {
    return prisma.review.create({ data, include });
  },

  update(id: string, data: Prisma.ReviewUpdateInput): Promise<ReviewWithAuthor> {
    return prisma.review.update({ where: { id }, data, include });
  },

  async search(
    where: Prisma.ReviewWhereInput,
    options: { sort: "recent" | "rating_desc" | "rating_asc"; page: number; pageSize: number }
  ): Promise<{ items: ReviewWithAuthor[]; total: number }> {
    const orderBy: Prisma.ReviewOrderByWithRelationInput =
      options.sort === "rating_desc"
        ? { rating: "desc" }
        : options.sort === "rating_asc"
          ? { rating: "asc" }
          : { createdAt: "desc" };

    const [items, total] = await Promise.all([
      prisma.review.findMany({
        where,
        include,
        orderBy,
        skip: (options.page - 1) * options.pageSize,
        take: options.pageSize,
      }),
      prisma.review.count({ where }),
    ]);
    return { items, total };
  },

  /** Every rating for a subject, for the average and the histogram. */
  ratingsFor(where: Prisma.ReviewWhereInput): Promise<Array<{ rating: number }>> {
    return prisma.review.findMany({ where, select: { rating: true } });
  },

  aggregate(where: Prisma.ReviewWhereInput) {
    return prisma.review.aggregate({
      where,
      _avg: { rating: true },
      _count: { rating: true },
    });
  },
};
