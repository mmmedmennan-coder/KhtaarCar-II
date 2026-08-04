import { z } from "zod";

export const createStaffSchema = z.object({
  name: z.string().trim().min(2),
  email: z.string().trim().toLowerCase().email(),
  phone: z.string().trim().min(8),
  role: z.enum(["admin", "superadmin"]).default("admin"),
  // Temp password — the created account must change it on first login in a
  // real deployment; here we still require it to be set explicitly rather
  // than defaulting to something guessable.
  temporaryPassword: z.string().min(8),
});
