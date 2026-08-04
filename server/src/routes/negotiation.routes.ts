import { Router } from "express";
import { negotiationService } from "../services/negotiation.service";
import { userRepository } from "../repositories/user.repository";
import { validate } from "../middleware/validate";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import {
  counterOfferSchema,
  openNegotiationSchema,
  updateNegotiationSchema,
} from "../domain/schemas/negotiation.schema";

export const negotiationRouter = Router();

negotiationRouter.post(
  "/",
  requireAuth,
  validate(openNegotiationSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const negotiation = await negotiationService.open(req.body, req.user!.id);
    res.status(201).json(negotiation);
  })
);

negotiationRouter.post(
  "/:id/counter",
  requireAuth,
  validate(counterOfferSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    // Renter's display name is looked up server-side, never trusted from the request body.
    const renter = await userRepository.findById(req.user!.id);
    const negotiation = await negotiationService.counter(
      req.params.id,
      req.body,
      req.user!.id,
      renter?.name ?? "Renter"
    );
    res.json(negotiation);
  })
);

negotiationRouter.patch(
  "/:id",
  requireAuth,
  validate(updateNegotiationSchema),
  asyncHandler(async (req, res) => {
    res.json(await negotiationService.setStatus(req.params.id, req.body.status));
  })
);

export const messageRouter = Router();

messageRouter.get(
  "/:negotiationId",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json(await negotiationService.listMessages(req.params.negotiationId));
  })
);
