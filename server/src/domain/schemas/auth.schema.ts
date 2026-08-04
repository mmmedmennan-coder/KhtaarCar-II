import { z } from "zod";

/**
 * Request validation for the identity module.
 *
 * Every rule here is enforced again by the database or the service layer
 * where it matters (uniqueness, ownership); zod's job is to reject obviously
 * bad input early, with a French message the client can show verbatim.
 */

/** Accepts `+212612345678` and `0612345678`, normalising to the former. */
export const moroccanPhone = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s.-]/g, ""))
  .refine((v) => /^(?:\+212|0)[5-7]\d{8}$/.test(v), "Numéro de téléphone marocain invalide.")
  .transform((v) => (v.startsWith("0") ? `+212${v.slice(1)}` : v));

export const email = z.string().trim().toLowerCase().email("Adresse e-mail invalide.").max(254);

export const strongPassword = z
  .string()
  .min(8, "Le mot de passe doit contenir au moins 8 caractères.")
  // bcrypt silently ignores bytes past 72; rejecting is honest, truncating
  // would mean two different passwords unlocking the same account.
  .max(72, "Le mot de passe ne peut pas dépasser 72 caractères.")
  .regex(/[A-Z]/, "Le mot de passe doit contenir au moins une majuscule.")
  .regex(/[0-9]/, "Le mot de passe doit contenir au moins un chiffre.");

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Le mot de passe est requis."),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const registerSchema = z
  .object({
    email,
    password: strongPassword,
    name: z.string().trim().min(2, "Le nom est requis.").max(120),
    phone: moroccanPhone,
    // `admin` and `superadmin` are deliberately absent: privileged accounts
    // are provisioned, never self-registered.
    role: z.enum(["renter", "agency"]).default("renter"),
    /** Required when role is `agency`: the company's trading name and city. */
    agencyName: z.string().trim().min(2).max(160).optional(),
    agencyCity: z.string().trim().min(2).max(80).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.role !== "agency") return;
    if (!value.agencyName) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["agencyName"],
        message: "Le nom de l'agence est requis.",
      });
    }
    if (!value.agencyCity) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["agencyCity"],
        message: "La ville de l'agence est requise.",
      });
    }
  });
export type RegisterInput = z.infer<typeof registerSchema>;

/** Body of POST /api/auth/refresh — mobile sends the token, web uses the cookie. */
export const refreshSchema = z.object({
  refreshToken: z.string().min(10).optional(),
});
export type RefreshInput = z.infer<typeof refreshSchema>;

export const requestCodeSchema = z.object({
  channel: z.enum(["email", "sms"]),
});
export type RequestCodeInput = z.infer<typeof requestCodeSchema>;

export const confirmCodeSchema = z.object({
  channel: z.enum(["email", "sms"]),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Le code doit contenir 6 chiffres."),
});
export type ConfirmCodeInput = z.infer<typeof confirmCodeSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Le mot de passe actuel est requis."),
  newPassword: strongPassword,
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

const httpsUrl = z
  .string()
  .trim()
  .url("Lien de document invalide.")
  .refine((v) => v.startsWith("https://"), "Les documents doivent être servis en HTTPS.");

/** KYC upload for a renter: national ID card (CIN) + driving licence. */
export const renterDocumentsSchema = z
  .object({
    cinFront: httpsUrl.optional(),
    cinBack: httpsUrl.optional(),
    licenseFront: httpsUrl.optional(),
    licenseBack: httpsUrl.optional(),
  })
  .refine((v) => Object.values(v).some(Boolean), "Fournissez au moins un document.");
export type RenterDocumentsInput = z.infer<typeof renterDocumentsSchema>;

/** Legal-entity documents for a rental company. */
export const agencyDocumentsSchema = z
  .object({
    registreCommerce: z.string().trim().min(3).max(40).optional(),
    taxId: z.string().trim().min(3).max(40).optional(),
    rcDocUrl: httpsUrl.optional(),
    taxDocUrl: httpsUrl.optional(),
    insuranceDocUrl: httpsUrl.optional(),
  })
  .refine((v) => Object.values(v).some(Boolean), "Fournissez au moins un document.");
export type AgencyDocumentsInput = z.infer<typeof agencyDocumentsSchema>;

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    phone: moroccanPhone.optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), "Aucune modification fournie.");
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
