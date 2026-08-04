import { z } from "zod";

const httpsUrl = z
  .string()
  .trim()
  .url("Lien invalide.")
  .refine((v) => v.startsWith("https://"), "Les pièces jointes doivent être servies en HTTPS.");

export const openNegotiationSchema = z.object({
  carId: z.string().min(1, "Le véhicule est requis."),
  offeredPrice: z.coerce.number().int().positive("Le prix proposé doit être positif."),
  message: z.string().trim().max(1000).optional(),
});
export type OpenNegotiationInput = z.infer<typeof openNegotiationSchema>;

export const counterOfferSchema = z.object({
  offeredPrice: z.coerce.number().int().positive("Le prix proposé doit être positif."),
  message: z.string().trim().max(1000).optional(),
});
export type CounterOfferInput = z.infer<typeof counterOfferSchema>;

/** Agency-side decision on the renter's current offer. */
export const respondSchema = z
  .object({
    action: z.enum(["accept", "counter", "decline"]),
    counterPrice: z.coerce.number().int().positive().optional(),
    message: z.string().trim().max(1000).optional(),
  })
  .refine((v) => v.action !== "counter" || v.counterPrice !== undefined, {
    path: ["counterPrice"],
    message: "Indiquez le prix de votre contre-proposition.",
  });
export type RespondInput = z.infer<typeof respondSchema>;

export const negotiationQuerySchema = z.object({
  status: z.enum(["open", "accepted", "declined", "converted"]).optional(),
  carId: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});
export type NegotiationQuery = z.infer<typeof negotiationQuerySchema>;

export const sendMessageSchema = z
  .object({
    text: z.string().trim().max(2000).optional(),
    attachmentUrl: httpsUrl.optional(),
  })
  .refine(
    (v) => (v.text?.length ?? 0) > 0 || v.attachmentUrl !== undefined,
    "Un message ou une pièce jointe est requis."
  );
export type SendMessageInput = z.infer<typeof sendMessageSchema>;

export const blockUserSchema = z.object({
  userId: z.string().min(1),
  reason: z.string().trim().max(300).optional(),
});
export type BlockUserInput = z.infer<typeof blockUserSchema>;

export const reportSchema = z
  .object({
    reason: z.enum(["spam", "harassment", "fraud", "inappropriate_content", "other"]),
    details: z.string().trim().max(1000).optional(),
    reportedUserId: z.string().min(1).optional(),
    carId: z.string().min(1).optional(),
    negotiationId: z.string().min(1).optional(),
  })
  .refine(
    (v) => Boolean(v.reportedUserId || v.carId || v.negotiationId),
    "Indiquez ce que vous signalez."
  )
  .refine((v) => v.reason !== "other" || (v.details?.length ?? 0) >= 10, {
    path: ["details"],
    message: "Précisez le motif du signalement.",
  });
export type ReportInput = z.infer<typeof reportSchema>;
