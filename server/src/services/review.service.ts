import type { ReviewDirection } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { reviewRepository, type ReviewWithAuthor } from "../repositories/review.repository";
import { bookingRepository } from "../repositories/booking.repository";
import { notificationService } from "./notification.service";
import {
  canReply,
  canReview,
  directionFor,
  ratingHistogram,
  recomputeAverage,
} from "./review-policy";
import { ConflictError, ForbiddenError, NotFoundError } from "../lib/errors";
import type {
  CreateReviewInput,
  ReplyReviewInput,
  ReviewQuery,
} from "../domain/schemas/review.schema";

export interface Requester {
  id: string;
  role: string;
  agencyId?: string | null;
}

function isPrivileged(requester: Requester): boolean {
  return requester.role === "admin" || requester.role === "superadmin";
}

export function toReviewDto(review: ReviewWithAuthor) {
  return {
    id: review.id,
    bookingId: review.bookingId,
    direction: review.direction,
    carId: review.carId,
    agencyId: review.agencyId,
    authorId: review.renterId,
    authorName: review.renter.name,
    subjectUserId: review.subjectUserId ?? undefined,
    rating: review.rating,
    text: review.text,
    reply: review.reply ?? undefined,
    repliedAt: review.repliedAt?.toISOString(),
    createdAt: review.createdAt.toISOString(),
  };
}

export type ReviewDto = ReturnType<typeof toReviewDto>;

export const reviewService = {
  async search(query: ReviewQuery) {
    const where = {
      ...(query.carId ? { carId: query.carId } : {}),
      ...(query.agencyId ? { agencyId: query.agencyId } : {}),
      ...(query.userId ? { subjectUserId: query.userId } : {}),
      ...(query.direction ? { direction: query.direction } : {}),
      ...(query.minRating ? { rating: { gte: query.minRating } } : {}),
    };

    const [{ items, total }, ratings] = await Promise.all([
      reviewRepository.search(where, query),
      reviewRepository.ratingsFor(where),
    ]);

    const values = ratings.map((r) => r.rating);
    const sum = values.reduce((acc, r) => acc + r, 0);

    return {
      items: items.map(toReviewDto),
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
      summary: {
        average: recomputeAverage(sum, values.length),
        count: values.length,
        histogram: ratingHistogram(values),
      },
    };
  },

  /**
   * Leaves a review for a booking.
   *
   * Which direction it takes is derived from who the caller is, never from
   * the request body — otherwise a renter could file a review *as* the agency.
   */
  async create(input: CreateReviewInput, requester: Requester): Promise<ReviewDto> {
    const booking = await bookingRepository.findById(input.bookingId);
    if (!booking) throw new NotFoundError("Réservation introuvable.");

    const isRenter = booking.renterId === requester.id;
    const isAgencySide = requester.role === "agency" && requester.agencyId === booking.agencyId;
    if (!isRenter && !isAgencySide) {
      // 404, not 403: a stranger should not learn the booking exists.
      throw new NotFoundError("Réservation introuvable.");
    }

    const direction: ReviewDirection = directionFor(isRenter ? "renter" : "agency");
    const existing = await reviewRepository.findForBooking(input.bookingId, direction);

    const eligibility = canReview({
      status: booking.status,
      endDate: booking.endDate,
      alreadyReviewed: existing !== null,
    });
    if (!eligibility.allowed) throw new ConflictError(eligibility.reason!);

    const review = await reviewRepository.create({
      bookingId: booking.id,
      direction,
      carId: booking.carId,
      agencyId: booking.agencyId,
      renterId: requester.id,
      // An agency's review rates the renter; a renter's rates the vehicle.
      subjectUserId: direction === "agency_to_renter" ? booking.renterId : null,
      rating: input.rating,
      text: input.text,
    });

    await this.refreshAggregates({
      carId: booking.carId,
      agencyId: booking.agencyId,
      ...(direction === "agency_to_renter" ? { userId: booking.renterId } : {}),
    });

    if (direction === "renter_to_agency") {
      await notificationService.notifyAgency(
        booking.agencyId,
        "Nouvel avis",
        `${review.renter.name} a laissé un avis ${input.rating}/5 sur ${booking.car.make} ${booking.car.model}.`,
        "review"
      );
    } else {
      await notificationService.notifyUser(
        booking.renterId,
        "Nouvel avis vous concernant",
        `L'agence vous a attribué la note de ${input.rating}/5.`,
        "review"
      );
    }

    return toReviewDto(review);
  },

  /** The agency answers a review. Reviews themselves are never editable. */
  async reply(id: string, input: ReplyReviewInput, requester: Requester): Promise<ReviewDto> {
    const review = await reviewRepository.findById(id);
    if (!review) throw new NotFoundError("Avis introuvable.");

    const isAgencySide = requester.role === "agency" && requester.agencyId === review.agencyId;
    if (!isAgencySide && !isPrivileged(requester)) {
      throw new ForbiddenError("Seule l'agence concernée peut répondre à cet avis.");
    }
    if (review.direction !== "renter_to_agency") {
      throw new ConflictError("Seuls les avis des locataires peuvent recevoir une réponse.");
    }

    const allowed = canReply(review.reply);
    if (!allowed.allowed) throw new ConflictError(allowed.reason!);

    const updated = await reviewRepository.update(id, {
      reply: input.reply,
      repliedAt: new Date(),
    });

    await notificationService.notifyUser(
      review.renterId,
      "Réponse à votre avis",
      "L'agence a répondu à l'avis que vous avez laissé.",
      "review"
    );

    return toReviewDto(updated);
  },

  /** What the current user still owes a review on. */
  async pending(requester: Requester): Promise<Array<{ bookingId: string; carLabel: string }>> {
    const isAgency = requester.role === "agency" && requester.agencyId;
    const direction: ReviewDirection = isAgency ? "agency_to_renter" : "renter_to_agency";

    const bookings = await prisma.booking.findMany({
      where: {
        ...(isAgency ? { agencyId: requester.agencyId! } : { renterId: requester.id }),
        status: { in: ["vehicle_picked_up", "payout_released", "completed"] },
      },
      include: { car: { select: { make: true, model: true } } },
      orderBy: { endDate: "desc" },
      take: 50,
    });

    const reviewed = await prisma.review.findMany({
      where: { bookingId: { in: bookings.map((b) => b.id) }, direction },
      select: { bookingId: true },
    });
    const done = new Set(reviewed.map((r) => r.bookingId));

    return bookings
      .filter((b) => !done.has(b.id))
      .filter((b) => canReview({ status: b.status, endDate: b.endDate, alreadyReviewed: false }).allowed)
      .map((b) => ({ bookingId: b.id, carLabel: `${b.car.make} ${b.car.model}` }));
  },

  /**
   * Recomputes the denormalised averages after a review lands.
   *
   * Averages are stored on the car, agency and user so listings can be sorted
   * by rating without an aggregate per row; this is the single place they are
   * written, so they cannot drift apart.
   */
  async refreshAggregates(subject: { carId?: string; agencyId?: string; userId?: string }) {
    if (subject.carId) {
      const agg = await reviewRepository.aggregate({
        carId: subject.carId,
        direction: "renter_to_agency",
      });
      await prisma.car.update({
        where: { id: subject.carId },
        data: {
          rating: recomputeAverage((agg._avg.rating ?? 0) * agg._count.rating, agg._count.rating),
          reviewsCount: agg._count.rating,
        },
      });
    }

    if (subject.agencyId) {
      const agg = await reviewRepository.aggregate({
        agencyId: subject.agencyId,
        direction: "renter_to_agency",
      });
      await prisma.agency.update({
        where: { id: subject.agencyId },
        data: {
          rating: recomputeAverage((agg._avg.rating ?? 0) * agg._count.rating, agg._count.rating),
          totalReviews: agg._count.rating,
        },
      });
    }

    if (subject.userId) {
      const agg = await reviewRepository.aggregate({
        subjectUserId: subject.userId,
        direction: "agency_to_renter",
      });
      await prisma.user.update({
        where: { id: subject.userId },
        data: {
          ratingAvg: recomputeAverage((agg._avg.rating ?? 0) * agg._count.rating, agg._count.rating),
          ratingCount: agg._count.rating,
        },
      });
    }
  },
};
