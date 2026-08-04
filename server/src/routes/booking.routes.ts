import { Router } from "express";
import { bookingService } from "../services/booking.service";
import { calculateBookingPrice } from "../services/pricing.service";
import { validate } from "../middleware/validate";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import {
  createBookingSchema,
  pricingPreviewSchema,
  updateBookingSchema,
} from "../domain/schemas/booking.schema";

export const bookingRouter = Router();

bookingRouter.get(
  "/",
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await bookingService.listForUser(req.user!));
  })
);

bookingRouter.post(
  "/",
  requireAuth,
  validate(createBookingSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const booking = await bookingService.create(req.body, req.user!);
    res.status(201).json(booking);
  })
);

bookingRouter.patch(
  "/:id",
  requireAuth,
  validate(updateBookingSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await bookingService.update(req.params.id, req.body, req.user!));
  })
);

export const pricingRouter = Router();

pricingRouter.post(
  "/calculate",
  validate(pricingPreviewSchema),
  asyncHandler(async (req, res) => {
    res.json(calculateBookingPrice(req.body));
  })
);
