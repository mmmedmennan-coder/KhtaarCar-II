import { Router } from "express";
import { reviewService } from "../services/review.service";
import { validate } from "../middleware/validate";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { createReviewSchema } from "../domain/schemas/review.schema";

export const reviewRouter = Router();

reviewRouter.get(
  "/:carId",
  asyncHandler(async (req, res) => {
    res.json(await reviewService.listForCar(req.params.carId));
  })
);

reviewRouter.post(
  "/",
  requireAuth,
  validate(createReviewSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { carId, rating, text } = req.body;
    const review = await reviewService.create(carId, req.user!.id, rating, text);
    res.status(201).json(review);
  })
);
