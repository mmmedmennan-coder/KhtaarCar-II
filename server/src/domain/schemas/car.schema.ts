import { z } from "zod";

export const carQuerySchema = z.object({
  city: z.string().trim().optional(),
  category: z.string().trim().optional(),
  transmission: z.string().trim().optional(),
  search: z.string().trim().optional(),
  minPrice: z.coerce.number().nonnegative().optional(),
  maxPrice: z.coerce.number().nonnegative().optional(),
  mode: z.enum(["ALL", "RENT", "SELL"]).optional(),
});
export type CarQuery = z.infer<typeof carQuerySchema>;

export const createCarSchema = z.object({
  make: z.string().trim().min(1),
  model: z.string().trim().min(1),
  year: z.coerce.number().int().min(1990).max(new Date().getFullYear() + 1),
  category: z.enum(["SUV", "Luxury", "Sedan", "Economy", "Electric"]),
  transmission: z.enum(["Automatic", "Manual"]),
  fuel: z.enum(["Diesel", "Gasoline", "Electric", "Hybrid"]),
  seats: z.coerce.number().int().min(1).max(12),
  city: z.string().trim().min(1),
  basePrice: z.coerce.number().positive(),
  minPrice: z.coerce.number().positive(),
  imageUrl: z.string().url(),
  images: z.array(z.string().url()).default([]),
  features: z.array(z.string()).default([]),
  mode: z.enum(["RENT", "SELL", "BOTH"]).default("RENT"),
});
export type CreateCarInput = z.infer<typeof createCarSchema>;
