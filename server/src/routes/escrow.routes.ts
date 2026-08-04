import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { paymentService } from "../services/payment.service";
import { validate } from "../middleware/validate";
import { requireAuth, requireRole, type AuthenticatedRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { writeLimiter } from "../middleware/rateLimit";
import { env } from "../lib/env";
import { UnauthorizedError } from "../lib/errors";
import { safeCompare } from "../lib/tokens";

/* --------------------------------------------------------------- schemas */

const releaseSchema = z.object({
  bookingId: z.string().min(1),
  notes: z.string().trim().max(500).optional(),
});

const reverseSchema = z.object({
  reason: z.string().trim().min(3, "Indiquez un motif.").max(500),
});

const payoutQuerySchema = z.object({
  status: z.enum(["pending", "released", "failed", "reversed"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/* ---------------------------------------------------------------- escrow */

export const escrowRouter = Router();
escrowRouter.use(requireAuth);

/**
 * The renter confirms they have the keys. This is the renter's protection as
 * much as the agency's payment trigger: until it happens (or the 24 h timer
 * expires) the money stays with the platform.
 */
escrowRouter.post(
  "/confirm-pickup",
  writeLimiter,
  validate(z.object({ bookingId: z.string().min(1) })),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await paymentService.confirmPickup(req.body.bookingId, req.user!));
  })
);

/**
 * Manual release. Ownership *and* eligibility are both checked in the
 * service — an agency asking early is refused, not obliged.
 */
escrowRouter.post(
  "/release",
  requireRole("agency", "admin", "superadmin"),
  writeLimiter,
  validate(releaseSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await paymentService.releaseByRequest(req.body.bookingId, req.user!, req.body.notes));
  })
);

/** Admin-only dispute tool: claw a payout back and re-hold the funds. */
escrowRouter.post(
  "/payouts/:payoutId/reverse",
  requireRole("admin", "superadmin"),
  writeLimiter,
  validate(reverseSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await paymentService.reverse(req.params.payoutId!, req.user!, req.body.reason));
  })
);

escrowRouter.get(
  "/bookings/:bookingId/payout",
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const payout = await paymentService.payoutForBooking(req.params.bookingId!, req.user!);
    if (!payout) {
      res.status(204).send();
      return;
    }
    res.json(payout);
  })
);

/* --------------------------------------------------------------- payouts */

export const payoutRouter = Router();
payoutRouter.use(requireAuth, requireRole("agency", "admin", "superadmin"));

payoutRouter.get(
  "/",
  validate(payoutQuerySchema, "query"),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await paymentService.listPayouts(req.user!, req.query as never));
  })
);

payoutRouter.get(
  "/earnings",
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await paymentService.earnings(req.user!));
  })
);

/* ------------------------------------------------------------------ cron */

/**
 * Shared-secret guard for the scheduler.
 *
 * A JWT is the wrong credential here: the caller is a cron runner, not a
 * person, and requiring an admin session would mean minting and storing a
 * long-lived admin token somewhere. When CRON_SECRET is unset the endpoint
 * refuses outright rather than falling open.
 */
function requireCronSecret(req: Request, _res: Response, next: NextFunction): void {
  const provided = req.get("x-cron-secret");
  if (!env.CRON_SECRET || !provided || !safeCompare(provided, env.CRON_SECRET)) {
    throw new UnauthorizedError("Clé de tâche planifiée invalide.");
  }
  next();
}

export const cronRouter = Router();

/**
 * Releases every hold whose 24 h timer has expired. Idempotent: a booking
 * already released is skipped, so re-running the job is always safe.
 */
cronRouter.post(
  "/check-release",
  requireCronSecret,
  asyncHandler(async (_req, res) => {
    const result = await paymentService.runAutoRelease();
    res.json({
      ...result,
      timestamp: new Date().toISOString(),
      message: `${result.released} versement(s) libéré(s) sur ${result.processed} éligible(s).`,
    });
  })
);
