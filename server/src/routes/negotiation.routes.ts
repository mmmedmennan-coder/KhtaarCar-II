import { Router } from "express";
import { negotiationService } from "../services/negotiation.service";
import { validate } from "../middleware/validate";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { writeLimiter } from "../middleware/rateLimit";
import {
  blockUserSchema,
  counterOfferSchema,
  negotiationQuerySchema,
  openNegotiationSchema,
  reportSchema,
  respondSchema,
  sendMessageSchema,
} from "../domain/schemas/negotiation.schema";

/* ---------------------------------------------------------- negotiations */

export const negotiationRouter = Router();

// Every negotiation endpoint is authenticated, and every handler resolves
// the caller's party (renter / agency / admin) before doing anything. The
// previous version had no authorization at all: any user could counter on
// anyone's thread, and PATCH /:id let anyone mark a negotiation accepted.
negotiationRouter.use(requireAuth);

negotiationRouter.get(
  "/",
  validate(negotiationQuerySchema, "query"),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await negotiationService.list(req.query as never, req.user!));
  })
);

negotiationRouter.post(
  "/",
  writeLimiter,
  validate(openNegotiationSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.status(201).json(await negotiationService.open(req.body, req.user!));
  })
);

negotiationRouter.get(
  "/:id",
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await negotiationService.getById(req.params.id!, req.user!));
  })
);

/** Renter-side: improve the offer. The policy answers for the agency. */
negotiationRouter.post(
  "/:id/counter",
  writeLimiter,
  validate(counterOfferSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await negotiationService.counter(req.params.id!, req.body, req.user!));
  })
);

/** Agency-side: accept, counter or decline by hand. */
negotiationRouter.post(
  "/:id/respond",
  writeLimiter,
  validate(respondSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await negotiationService.respond(req.params.id!, req.body, req.user!));
  })
);

negotiationRouter.post(
  "/:id/withdraw",
  writeLimiter,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await negotiationService.withdraw(req.params.id!, req.user!));
  })
);

/* -------------------------------------------------------------- messages */

export const messageRouter = Router();
messageRouter.use(requireAuth);

messageRouter.get(
  "/:negotiationId",
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await negotiationService.listMessages(req.params.negotiationId!, req.user!));
  })
);

messageRouter.get(
  "/:negotiationId/unread",
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json({ unread: await negotiationService.unreadCount(req.params.negotiationId!, req.user!) });
  })
);

messageRouter.post(
  "/:negotiationId",
  writeLimiter,
  validate(sendMessageSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res
      .status(201)
      .json(await negotiationService.sendMessage(req.params.negotiationId!, req.body, req.user!));
  })
);

/* ------------------------------------------------------------ moderation */

export const moderationRouter = Router();
moderationRouter.use(requireAuth);

moderationRouter.get(
  "/blocks",
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await negotiationService.listBlocked(req.user!));
  })
);

moderationRouter.post(
  "/blocks",
  writeLimiter,
  validate(blockUserSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.status(201).json(await negotiationService.block(req.body, req.user!));
  })
);

moderationRouter.delete(
  "/blocks/:userId",
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await negotiationService.unblock(req.params.userId!, req.user!));
  })
);

moderationRouter.post(
  "/reports",
  writeLimiter,
  validate(reportSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.status(201).json(await negotiationService.report(req.body, req.user!));
  })
);
