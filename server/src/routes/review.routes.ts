import { Router } from "express";
import { reviewService } from "../services/review.service";
import { validate } from "../middleware/validate";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { writeLimiter } from "../middleware/rateLimit";
import {
  createReviewSchema,
  replyReviewSchema,
  reviewQuerySchema,
} from "../domain/schemas/review.schema";

export const reviewRouter = Router();

/**
 * Public: reviews are what a prospective renter reads before booking, so the
 * listing is open. Everything that writes requires a completed rental.
 */
reviewRouter.get(
  "/",
  validate(reviewQuerySchema, "query"),
  asyncHandler(async (req, res) => {
    res.json(await reviewService.search(req.query as never));
  })
);

/** Bookings the caller has rented but not yet rated. */
reviewRouter.get(
  "/pending",
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await reviewService.pending(req.user!));
  })
);

reviewRouter.post(
  "/",
  requireAuth,
  writeLimiter,
  validate(createReviewSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.status(201).json(await reviewService.create(req.body, req.user!));
  })
);

reviewRouter.post(
  "/:id/reply",
  requireAuth,
  writeLimiter,
  validate(replyReviewSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await reviewService.reply(req.params.id!, req.body, req.user!));
  })
);
