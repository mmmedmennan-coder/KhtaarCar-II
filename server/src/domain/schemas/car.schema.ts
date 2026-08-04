import { z } from "zod";

const httpsUrl = z
  .string()
  .trim()
  .url("Lien invalide.")
  .refine((v) => v.startsWith("https://"), "Les médias doivent être servis en HTTPS.");

const isoDay = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Format de date attendu : AAAA-MM-JJ.")
  .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), "Date invalide.");

const percentage = z.coerce.number().int().min(0).max(100);

export const carQuerySchema = z.object({
  city: z.string().trim().max(80).optional(),
  category: z.string().trim().max(40).optional(),
  transmission: z.string().trim().max(20).optional(),
  fuel: z.string().trim().max(20).optional(),
  search: z.string().trim().max(120).optional(),
  minPrice: z.coerce.number().nonnegative().optional(),
  maxPrice: z.coerce.number().nonnegative().optional(),
  minSeats: z.coerce.number().int().min(1).max(12).optional(),
  mode: z.enum(["ALL", "RENT", "SELL"]).optional(),
  /** Only return listings free for this whole window. */
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  deliveryOnly: z.coerce.boolean().optional(),
  sort: z.enum(["recent", "price_asc", "price_desc", "rating"]).default("recent"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(60).default(24),
});
export type CarQuery = z.infer<typeof carQuerySchema>;

const pricingFields = {
  basePrice: z.coerce.number().int().positive("Le prix journalier doit être positif."),
  minPrice: z.coerce.number().int().positive("Le prix plancher doit être positif."),
  salePrice: z.coerce.number().int().positive().optional(),
  weekendSurchargePct: percentage.default(10),
  weeklyDiscountPct: percentage.default(10),
  monthlyDiscountPct: percentage.default(25),
  deliveryAvailable: z.coerce.boolean().default(false),
  deliveryFee: z.coerce.number().int().min(0).default(150),
};

const policyFields = {
  bookingFlow: z.enum(["instant", "manual"]).default("instant"),
  minRentalDays: z.coerce.number().int().min(1).max(365).default(1),
  maxRentalDays: z.coerce.number().int().min(1).max(365).default(90),
  cancellationRefundPct: percentage.default(50),
  cancellationCutoffHours: z.coerce.number().int().min(0).max(168).default(24),
};

const baseCarShape = {
  make: z.string().trim().min(1, "La marque est requise.").max(40),
  model: z.string().trim().min(1, "Le modèle est requis.").max(60),
  year: z.coerce
    .number()
    .int()
    .min(1990, "Année trop ancienne.")
    .max(new Date().getFullYear() + 1, "Année dans le futur."),
  category: z.enum(["SUV", "Luxury", "Sedan", "Economy", "Electric"]),
  transmission: z.enum(["Automatic", "Manual"]),
  fuel: z.enum(["Diesel", "Gasoline", "Electric", "Hybrid"]),
  seats: z.coerce.number().int().min(1).max(12),
  city: z.string().trim().min(1, "La ville est requise.").max(80),
  description: z.string().trim().max(2000).optional(),
  mileageKm: z.coerce.number().int().min(0).max(1_000_000).optional(),
  plate: z.string().trim().max(20).optional(),
  imageUrl: httpsUrl,
  images: z.array(httpsUrl).max(20).default([]),
  videos: z.array(httpsUrl).max(5).default([]),
  features: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  mode: z.enum(["RENT", "SELL", "BOTH"]).default("RENT"),
  ...pricingFields,
  ...policyFields,
};

/**
 * Cross-field rules that a per-field schema cannot express. Applied to both
 * create and update so a listing can never be edited into an invalid state
 * that it could not have been created in.
 */
function refineCar<T extends z.ZodTypeAny>(schema: T) {
  return schema.superRefine((value: Record<string, unknown>, ctx: z.RefinementCtx) => {
    const base = value.basePrice as number | undefined;
    const min = value.minPrice as number | undefined;
    if (base !== undefined && min !== undefined && min > base) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["minPrice"],
        message: "Le prix plancher ne peut pas dépasser le prix journalier.",
      });
    }

    const minDays = value.minRentalDays as number | undefined;
    const maxDays = value.maxRentalDays as number | undefined;
    if (minDays !== undefined && maxDays !== undefined && minDays > maxDays) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["maxRentalDays"],
        message: "La durée maximale doit être supérieure ou égale à la durée minimale.",
      });
    }

    const mode = value.mode as string | undefined;
    if ((mode === "SELL" || mode === "BOTH") && value.salePrice === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["salePrice"],
        message: "Un prix de vente est requis pour un véhicule mis en vente.",
      });
    }
  });
}

export const createCarSchema = refineCar(z.object(baseCarShape));
export type CreateCarInput = z.infer<typeof createCarSchema>;

/** Every field optional, but the cross-field rules still hold on what is sent. */
export const updateCarSchema = refineCar(
  z
    .object(baseCarShape)
    .partial()
    .refine((v) => Object.keys(v).length > 0, "Aucune modification fournie.")
);
export type UpdateCarInput = z.infer<typeof updateCarSchema>;

export const carAvailabilitySchema = z
  .object({
    block: z.array(isoDay).max(366).default([]),
    unblock: z.array(isoDay).max(366).default([]),
  })
  .refine(
    (v) => v.block.length > 0 || v.unblock.length > 0,
    "Indiquez au moins une date à bloquer ou à libérer."
  )
  .refine(
    (v) => !v.block.some((d) => v.unblock.includes(d)),
    "Une même date ne peut pas être bloquée et libérée simultanément."
  );
export type CarAvailabilityInput = z.infer<typeof carAvailabilitySchema>;

export const carDocumentsSchema = z
  .object({
    registrationDocUrl: httpsUrl.optional(),
    insuranceDocUrl: httpsUrl.optional(),
    ownershipDocUrl: httpsUrl.optional(),
  })
  .refine((v) => Object.values(v).some(Boolean), "Fournissez au moins un document.");
export type CarDocumentsInput = z.infer<typeof carDocumentsSchema>;

export const carStatusSchema = z.object({
  status: z.enum(["draft", "published", "archived"]),
});
export type CarStatusInput = z.infer<typeof carStatusSchema>;

export const quoteSchema = z
  .object({
    carId: z.string().min(1),
    startDate: z.coerce.date(),
    endDate: z.coerce.date(),
    delivery: z.coerce.boolean().default(false),
  })
  .refine((v) => v.endDate.getTime() > v.startDate.getTime(), {
    path: ["endDate"],
    message: "La date de retour doit être postérieure à la date de départ.",
  });
export type QuoteInput = z.infer<typeof quoteSchema>;
