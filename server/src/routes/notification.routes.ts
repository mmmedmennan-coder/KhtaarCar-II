import { Router } from "express";
import { z } from "zod";
import { notificationService } from "../services/notification.service";
import { validate } from "../middleware/validate";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { writeLimiter } from "../middleware/rateLimit";

const NOTIFICATION_TYPES = [
  "booking",
  "payment",
  "negotiation",
  "message",
  "review",
  "document",
  "account",
  "system",
] as const;

const listQuerySchema = z.object({
  type: z.enum(NOTIFICATION_TYPES).optional(),
  unreadOnly: z.coerce.boolean().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(30),
});

const preferenceSchema = z
  .object({
    inApp: z.boolean().optional(),
    email: z.boolean().optional(),
    sms: z.boolean().optional(),
    push: z.boolean().optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), "Aucune modification fournie.");

const pushTokenSchema = z.object({
  token: z.string().trim().min(10).max(512),
  platform: z.enum(["ios", "android", "web"]),
});

export const notificationRouter = Router();
notificationRouter.use(requireAuth);

notificationRouter.get(
  "/",
  validate(listQuerySchema, "query"),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await notificationService.list(req.user!.id, req.query as never));
  })
);

/** Cheap endpoint for the navbar badge — no payload, just the count. */
notificationRouter.get(
  "/unread-count",
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json({ unread: await notificationService.unreadCount(req.user!.id) });
  })
);

notificationRouter.post(
  "/:id/read",
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await notificationService.markRead(req.params.id!, req.user!.id));
  })
);

notificationRouter.post(
  "/read-all",
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json({ updated: await notificationService.markAllRead(req.user!.id) });
  })
);

notificationRouter.delete(
  "/:id",
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await notificationService.remove(req.params.id!, req.user!.id);
    res.status(204).send();
  })
);

/* ---------------------------------------------------------- preferences */

notificationRouter.get(
  "/preferences",
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await notificationService.preferences(req.user!.id));
  })
);

notificationRouter.patch(
  "/preferences/:type",
  writeLimiter,
  validate(preferenceSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const type = z.enum(NOTIFICATION_TYPES).parse(req.params.type);
    res.json(await notificationService.updatePreference(req.user!.id, type, req.body));
  })
);

/* --------------------------------------------------------- push tokens */

notificationRouter.post(
  "/push-tokens",
  writeLimiter,
  validate(pushTokenSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res
      .status(201)
      .json(
        await notificationService.registerPushToken(
          req.user!.id,
          req.body.token,
          req.body.platform
        )
      );
  })
);

notificationRouter.delete(
  "/push-tokens/:token",
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await notificationService.removePushToken(req.user!.id, req.params.token!);
    res.status(204).send();
  })
);
