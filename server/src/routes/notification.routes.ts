import { Router } from "express";
import { notificationService } from "../services/notification.service";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";

export const notificationRouter = Router();

notificationRouter.get(
  "/",
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await notificationService.listForUser(req.user!.id));
  })
);

notificationRouter.post(
  "/read-all",
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await notificationService.markAllRead(req.user!.id);
    res.status(204).send();
  })
);
