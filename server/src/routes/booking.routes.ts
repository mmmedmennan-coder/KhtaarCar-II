import { Router } from "express";
import { bookingService } from "../services/booking.service";
import { validate } from "../middleware/validate";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { writeLimiter } from "../middleware/rateLimit";
import {
  bookingQuerySchema,
  cancelBookingSchema,
  createBookingSchema,
  pricingPreviewSchema,
  rejectBookingSchema,
} from "../domain/schemas/booking.schema";

export const bookingRouter = Router();

// Every booking endpoint is authenticated: there is no anonymous view of
// someone else's rental.
bookingRouter.use(requireAuth);

bookingRouter.get(
  "/",
  validate(bookingQuerySchema, "query"),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await bookingService.list(req.query as never, req.user!));
  })
);

bookingRouter.post(
  "/",
  writeLimiter,
  validate(createBookingSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.status(201).json(await bookingService.create(req.body, req.user!));
  })
);

bookingRouter.get(
  "/:id",
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await bookingService.getById(req.params.id!, req.user!));
  })
);

bookingRouter.get(
  "/:id/refund-preview",
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await bookingService.refundPreview(req.params.id!, req.user!));
  })
);

bookingRouter.post(
  "/:id/approve",
  writeLimiter,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await bookingService.approve(req.params.id!, req.user!));
  })
);

bookingRouter.post(
  "/:id/reject",
  writeLimiter,
  validate(rejectBookingSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await bookingService.reject(req.params.id!, req.body, req.user!));
  })
);

bookingRouter.post(
  "/:id/cancel",
  writeLimiter,
  validate(cancelBookingSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await bookingService.cancel(req.params.id!, req.body, req.user!));
  })
);

/* --------------------------------------------------------------- pricing */

export const pricingRouter = Router();

/**
 * Authenticated because the quote may reflect a private negotiated price.
 * The anonymous, list-price preview lives at POST /api/cars/quote.
 */
pricingRouter.post(
  "/calculate",
  requireAuth,
  validate(pricingPreviewSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await bookingService.preview(req.body, req.user!));
  })
);
