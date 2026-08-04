import { z } from "zod";

/**
 * Reviews are anchored to a booking, not to a car.
 *
 * That is the whole point: only someone who actually rented the vehicle may
 * rate it. The previous version accepted a bare `carId` from anyone, which
 * made the ratings meaningless.
 */
export const createReviewSchema = z.object({
  bookingId: z.string().min(1, "La réservation est requise."),
  rating: z.coerce
    .number()
    .int("La note doit être un entier.")
    .min(1, "La note minimale est 1.")
    .max(5, "La note maximale est 5."),
  text: z
    .string()
    .trim()
    .min(10, "Votre avis doit contenir au moins 10 caractères.")
    .max(2000, "Votre avis est trop long."),
});
export type CreateReviewInput = z.infer<typeof createReviewSchema>;

export const replyReviewSchema = z.object({
  reply: z
    .string()
    .trim()
    .min(2, "Votre réponse est trop courte.")
    .max(1000, "Votre réponse est trop longue."),
});
export type ReplyReviewInput = z.infer<typeof replyReviewSchema>;

export const reviewQuerySchema = z.object({
  carId: z.string().optional(),
  agencyId: z.string().optional(),
  userId: z.string().optional(),
  direction: z.enum(["renter_to_agency", "agency_to_renter"]).optional(),
  minRating: z.coerce.number().int().min(1).max(5).optional(),
  sort: z.enum(["recent", "rating_desc", "rating_asc"]).default("recent"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});
export type ReviewQuery = z.infer<typeof reviewQuerySchema>;
