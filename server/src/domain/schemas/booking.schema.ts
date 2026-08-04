import { z } from "zod";

export const createBookingSchema = z
  .object({
    carId: z.string().min(1),
    startDate: z.coerce.date(),
    endDate: z.coerce.date(),
    pricePerDay: z.coerce.number().positive(),
    paymentMethod: z.enum(["cash", "card", "bank_transfer"]),
    deliveryRequested: z.boolean().default(false),
  })
  .refine((data) => data.endDate > data.startDate, {
    message: "La date de fin doit être après la date de début.",
    path: ["endDate"],
  });
export type CreateBookingInput = z.infer<typeof createBookingSchema>;

export const updateBookingSchema = z.object({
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
  paymentStatus: z.enum(["unpaid", "paid", "held_escrow", "payout_released", "refunded"]).optional(),
});
export type UpdateBookingInput = z.infer<typeof updateBookingSchema>;

export const pricingPreviewSchema = z.object({
  pricePerDay: z.coerce.number().positive(),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  deliveryRequested: z.boolean().default(false),
});
