import { z } from "zod";

/**
 * Booking request validation.
 *
 * Note what is *absent*: the price. The client never sends an amount — the
 * server recomputes it from the vehicle's own configuration (or the accepted
 * negotiation) on every request. Trusting a client-supplied `pricePerDay`,
 * as the first version did, let anyone book a car for one dirham.
 */
export const createBookingSchema = z
  .object({
    carId: z.string().min(1, "Le véhicule est requis."),
    startDate: z.coerce.date(),
    endDate: z.coerce.date(),
    paymentMethod: z.enum(["cash", "card", "bank_transfer"]),
    deliveryRequested: z.coerce.boolean().default(false),
    deliveryAddress: z.string().trim().min(5).max(300).optional(),
    pickupLocation: z.string().trim().min(2).max(200).optional(),
    /** Set when converting an accepted negotiation into a booking. */
    negotiationId: z.string().min(1).optional(),
  })
  .refine((data) => data.endDate.getTime() > data.startDate.getTime(), {
    message: "La date de retour doit être postérieure à la date de départ.",
    path: ["endDate"],
  })
  .refine((data) => !data.deliveryRequested || Boolean(data.deliveryAddress), {
    message: "Une adresse de livraison est requise.",
    path: ["deliveryAddress"],
  });
export type CreateBookingInput = z.infer<typeof createBookingSchema>;

export const bookingQuerySchema = z.object({
  status: z
    .enum([
      "pending",
      "paid_reserved",
      "approved",
      "rejected",
      "vehicle_picked_up",
      "payout_released",
      "completed",
      "cancelled",
    ])
    .optional(),
  /** Agencies filter their own requests; renters only ever see their own. */
  carId: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type BookingQuery = z.infer<typeof bookingQuerySchema>;

export const rejectBookingSchema = z.object({
  reason: z.string().trim().min(3, "Indiquez un motif.").max(500),
});
export type RejectBookingInput = z.infer<typeof rejectBookingSchema>;

export const cancelBookingSchema = z.object({
  reason: z.string().trim().min(3, "Indiquez un motif.").max(500),
});
export type CancelBookingInput = z.infer<typeof cancelBookingSchema>;

/**
 * Standalone price preview keyed by vehicle, not by a caller-supplied rate.
 * Shares its shape with the car module's quote endpoint on purpose.
 */
export const pricingPreviewSchema = z
  .object({
    carId: z.string().min(1),
    startDate: z.coerce.date(),
    endDate: z.coerce.date(),
    deliveryRequested: z.coerce.boolean().default(false),
    negotiationId: z.string().min(1).optional(),
  })
  .refine((data) => data.endDate.getTime() > data.startDate.getTime(), {
    message: "La date de retour doit être postérieure à la date de départ.",
    path: ["endDate"],
  });
export type PricingPreviewInput = z.infer<typeof pricingPreviewSchema>;
