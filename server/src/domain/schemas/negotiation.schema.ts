import { z } from "zod";

export const openNegotiationSchema = z.object({
  carId: z.string().min(1),
  offeredPrice: z.coerce.number().positive(),
});
export type OpenNegotiationInput = z.infer<typeof openNegotiationSchema>;

export const counterOfferSchema = z.object({
  offeredPrice: z.coerce.number().positive(),
  message: z.string().trim().max(500).optional(),
});
export type CounterOfferInput = z.infer<typeof counterOfferSchema>;

export const updateNegotiationSchema = z.object({
  status: z.enum(["open", "accepted", "declined", "converted"]),
});
