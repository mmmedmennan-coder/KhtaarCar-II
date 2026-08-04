import { z } from "zod";

const page = z.coerce.number().int().min(1).default(1);
const pageSize = z.coerce.number().int().min(1).max(100).default(20);

const accountStatus = z.enum(["pending", "verified", "rejected", "suspended"]);
const documentStatus = z.enum(["unuploaded", "pending", "verified", "rejected"]);

/** Free-text search box. Bounded so a query cannot be used as a payload. */
const search = z.string().trim().max(120).optional();

/* ---------------------------------------------------------------- queues */

export const userQuerySchema = z.object({
  role: z.enum(["renter", "agency", "admin", "superadmin"]).optional(),
  status: accountStatus.optional(),
  docStatus: documentStatus.optional(),
  q: search,
  page,
  pageSize,
});
export type UserQuery = z.infer<typeof userQuerySchema>;

export const agencyQuerySchema = z.object({
  status: accountStatus.optional(),
  docStatus: documentStatus.optional(),
  q: search,
  page,
  pageSize,
});
export type AgencyQuery = z.infer<typeof agencyQuerySchema>;

export const carQuerySchema = z.object({
  docStatus: documentStatus.optional(),
  agencyId: z.string().min(1).optional(),
  q: search,
  page,
  pageSize,
});
export type CarQuery = z.infer<typeof carQuerySchema>;

export const reportQuerySchema = z.object({
  status: z.enum(["open", "reviewing", "resolved", "dismissed"]).optional(),
  page,
  pageSize,
});
export type ReportQuery = z.infer<typeof reportQuerySchema>;

export const auditQuerySchema = z.object({
  actorId: z.string().min(1).optional(),
  targetId: z.string().min(1).optional(),
  action: z.string().trim().max(60).optional(),
  page,
  pageSize,
});
export type AuditQuery = z.infer<typeof auditQuerySchema>;

export const payoutQuerySchema = z.object({
  status: z.enum(["pending", "released", "failed", "reversed"]).optional(),
  page,
  pageSize,
});
export type PayoutQuery = z.infer<typeof payoutQuerySchema>;

export const pageQuerySchema = z.object({ page, pageSize });
export type PageQuery = z.infer<typeof pageQuerySchema>;

/* ------------------------------------------------------------- decisions */

/**
 * A verdict on a set of documents.
 *
 * A rejection must carry a reason. The account holder is told exactly what
 * to fix; an admin who cannot articulate the problem has not finished
 * reviewing it. `superRefine` rather than `refine` so the error lands on the
 * `reason` field and the form can highlight it.
 */
export const documentDecisionSchema = z
  .object({
    decision: z.enum(["approve", "reject"]),
    reason: z.string().trim().min(5).max(500).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.decision === "reject" && !value.reason) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["reason"],
        message: "Indiquez le motif du refus : il est transmis à l'utilisateur.",
      });
    }
  });
export type DocumentDecision = z.infer<typeof documentDecisionSchema>;

export const suspendSchema = z.object({
  reason: z.string().trim().min(5, "Indiquez un motif de suspension.").max(500),
});
export type SuspendInput = z.infer<typeof suspendSchema>;

export const reinstateSchema = z.object({
  note: z.string().trim().max(500).optional(),
});
export type ReinstateInput = z.infer<typeof reinstateSchema>;

export const resolveReportSchema = z.object({
  status: z.enum(["reviewing", "resolved", "dismissed"]),
  note: z.string().trim().max(1000).optional(),
});
export type ResolveReportInput = z.infer<typeof resolveReportSchema>;

/* --------------------------------------------------------------- staffing */

export const createStaffSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email(),
  phone: z.string().trim().min(8).max(20),
  // `superadmin` is absent on purpose: the API can create colleagues, never
  // peers with the power to create more of themselves.
  role: z.literal("admin").default("admin"),
  /**
   * Set explicitly rather than generated, so it is never derived from
   * something guessable like the e-mail address.
   */
  temporaryPassword: z.string().min(12, "Au moins 12 caractères.").max(200),
});
export type CreateStaffInput = z.infer<typeof createStaffSchema>;

/* -------------------------------------------------------------- settings */

export const commissionSchema = z.object({
  /**
   * Percentage of each booking the platform keeps. Capped at 50: above that
   * the agency receives less than half of what the renter paid, which is
   * far more likely to be a typo than an intent.
   */
  commissionPct: z.coerce.number().min(0).max(50),
  reason: z.string().trim().max(500).optional(),
});
export type CommissionInput = z.infer<typeof commissionSchema>;

/* ------------------------------------------------------------- analytics */

export const analyticsQuerySchema = z
  .object({
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, {
    path: ["from"],
    message: "La date de début doit précéder la date de fin.",
  });
export type AnalyticsQuery = z.infer<typeof analyticsQuerySchema>;

/* ---------------------------------------------------------------- content */

export const moderateCarSchema = z.object({
  action: z.enum(["archive", "publish"]),
  reason: z.string().trim().max(500).optional(),
});
export type ModerateCarInput = z.infer<typeof moderateCarSchema>;

export const moderatePostSchema = z.object({
  action: z.enum(["hide", "restore"]),
  reason: z.string().trim().min(5).max(500),
});
export type ModeratePostInput = z.infer<typeof moderatePostSchema>;
