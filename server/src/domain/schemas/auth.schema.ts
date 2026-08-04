import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Adresse e-mail invalide."),
  password: z.string().min(1, "Le mot de passe est requis."),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email("Adresse e-mail invalide."),
  password: z
    .string()
    .min(8, "Le mot de passe doit contenir au moins 8 caractères.")
    .regex(/[A-Z]/, "Le mot de passe doit contenir au moins une majuscule.")
    .regex(/[0-9]/, "Le mot de passe doit contenir au moins un chiffre."),
  name: z.string().trim().min(2, "Le nom est requis."),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9\s-]{8,15}$/, "Numéro de téléphone invalide."),
  role: z.enum(["renter", "agency"]).default("renter"),
});
export type RegisterInput = z.infer<typeof registerSchema>;
