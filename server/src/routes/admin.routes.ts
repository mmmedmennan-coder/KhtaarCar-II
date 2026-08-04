import { Router } from "express";
import { z } from "zod";
import { adminService, assertAdmin } from "../services/admin.service";
import { validate } from "../middleware/validate";
import { requireAuth, requireRole, type AuthenticatedRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { writeLimiter } from "../middleware/rateLimit";
import {
  agencyQuerySchema,
  analyticsQuerySchema,
  auditQuerySchema,
  carQuerySchema,
  commissionSchema,
  createStaffSchema,
  documentDecisionSchema,
  moderateCarSchema,
  moderatePostSchema,
  pageQuerySchema,
  payoutQuerySchema,
  reinstateSchema,
  reportQuerySchema,
  resolveReportSchema,
  suspendSchema,
  userQuerySchema,
} from "../domain/schemas/admin.schema";

/** Path parameters are validated too — an id is user input like any other. */
const idParam = z.object({ id: z.string().min(1).max(64) });

export const adminRouter = Router();

// Every route below requires an authenticated admin or superadmin. Applied
// at the router level rather than per route, so a route added later cannot
// go out unguarded because someone forgot a middleware.
adminRouter.use(requireAuth, requireRole("admin", "superadmin"));

/* ----------------------------------------------------------------- users */

adminRouter.get(
  "/users",
  validate(userQuerySchema, "query"),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await adminService.listUsers(req.query as never));
  })
);

adminRouter.get(
  "/users/:id",
  validate(idParam, "params"),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await adminService.getUser(req.params.id!));
  })
);

adminRouter.post(
  "/users/:id/documents",
  writeLimiter,
  validate(idParam, "params"),
  validate(documentDecisionSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(
      await adminService.reviewUserDocuments(req.params.id!, req.body, assertAdmin(req.user))
    );
  })
);

adminRouter.post(
  "/users/:id/suspend",
  writeLimiter,
  validate(idParam, "params"),
  validate(suspendSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await adminService.suspendUser(req.params.id!, req.body, assertAdmin(req.user)));
  })
);

adminRouter.post(
  "/users/:id/reinstate",
  writeLimiter,
  validate(idParam, "params"),
  validate(reinstateSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await adminService.reinstateUser(req.params.id!, req.body, assertAdmin(req.user)));
  })
);

adminRouter.delete(
  "/users/:id",
  writeLimiter,
  validate(idParam, "params"),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await adminService.deleteUser(req.params.id!, assertAdmin(req.user)));
  })
);

/* -------------------------------------------------------------- agencies */

adminRouter.get(
  "/agencies",
  validate(agencyQuerySchema, "query"),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await adminService.listAgencies(req.query as never));
  })
);

adminRouter.post(
  "/agencies/:id/documents",
  writeLimiter,
  validate(idParam, "params"),
  validate(documentDecisionSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(
      await adminService.reviewAgencyDocuments(req.params.id!, req.body, assertAdmin(req.user))
    );
  })
);

/* -------------------------------------------------------------- vehicles */

adminRouter.get(
  "/cars",
  validate(carQuerySchema, "query"),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await adminService.listCars(req.query as never));
  })
);

adminRouter.post(
  "/cars/:id/documents",
  writeLimiter,
  validate(idParam, "params"),
  validate(documentDecisionSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await adminService.reviewCarDocuments(req.params.id!, req.body, assertAdmin(req.user)));
  })
);

adminRouter.post(
  "/cars/:id/moderate",
  writeLimiter,
  validate(idParam, "params"),
  validate(moderateCarSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await adminService.moderateCar(req.params.id!, req.body, assertAdmin(req.user)));
  })
);

adminRouter.delete(
  "/cars/:id",
  writeLimiter,
  validate(idParam, "params"),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await adminService.deleteCar(req.params.id!, assertAdmin(req.user)));
  })
);

/* ------------------------------------------------------------ moderation */

adminRouter.get(
  "/reports",
  validate(reportQuerySchema, "query"),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await adminService.listReports(req.query as never));
  })
);

adminRouter.post(
  "/reports/:id/resolve",
  writeLimiter,
  validate(idParam, "params"),
  validate(resolveReportSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await adminService.resolveReport(req.params.id!, req.body, assertAdmin(req.user)));
  })
);

adminRouter.post(
  "/feed/:id/moderate",
  writeLimiter,
  validate(idParam, "params"),
  validate(moderatePostSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await adminService.moderatePost(req.params.id!, req.body, assertAdmin(req.user)));
  })
);

/* ------------------------------------------------ money: disputes/payouts */

adminRouter.get(
  "/disputes",
  validate(pageQuerySchema, "query"),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await adminService.listDisputes(req.query as never));
  })
);

adminRouter.get(
  "/payouts",
  validate(payoutQuerySchema, "query"),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await adminService.listPayouts(req.query as never));
  })
);

/* ------------------------------------------------------------- analytics */

adminRouter.get(
  "/analytics",
  validate(analyticsQuerySchema, "query"),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await adminService.analytics(req.query as never));
  })
);

adminRouter.get(
  "/audit",
  validate(auditQuerySchema, "query"),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await adminService.listAudit(req.query as never));
  })
);

/* ------------------------------------------------------- settings & staff */

adminRouter.get(
  "/settings/commission",
  asyncHandler(async (_req, res) => {
    res.json(await adminService.getCommission());
  })
);

// Superadmin-only here *and* in the service. The route guard documents the
// intent; the service guard is what still holds if this router is ever
// remounted somewhere less careful.
adminRouter.put(
  "/settings/commission",
  requireRole("superadmin"),
  writeLimiter,
  validate(commissionSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await adminService.setCommission(req.body, assertAdmin(req.user)));
  })
);

adminRouter.post(
  "/staff",
  requireRole("superadmin"),
  writeLimiter,
  validate(createStaffSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.status(201).json(await adminService.createStaff(req.body, assertAdmin(req.user)));
  })
);
