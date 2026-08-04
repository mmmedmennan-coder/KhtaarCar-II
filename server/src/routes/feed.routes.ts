import { Router } from "express";
import { z } from "zod";
import { feedService } from "../services/feed.service";
import { validate } from "../middleware/validate";
import { optionalAuth, requireAuth, type AuthenticatedRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { writeLimiter } from "../middleware/rateLimit";
import {
  createPostSchema,
  feedCommentSchema,
  feedQuerySchema,
  updatePostSchema,
} from "../domain/schemas/feed.schema";

export const feedRouter = Router();

/**
 * Public reads use `optionalAuth`: an anonymous visitor sees the feed, and a
 * signed-in one additionally gets `likedByViewer` resolved for themselves.
 */
feedRouter.get(
  "/",
  optionalAuth,
  validate(feedQuerySchema, "query"),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await feedService.list(req.query as never, req.user));
  })
);

feedRouter.get(
  "/:id",
  optionalAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await feedService.getById(req.params.id!, req.user));
  })
);

feedRouter.post(
  "/:id/view",
  asyncHandler(async (req, res) => {
    res.json(await feedService.recordView(req.params.id!));
  })
);

/* ------------------------------------------------------- agency authoring */

feedRouter.post(
  "/",
  requireAuth,
  writeLimiter,
  validate(createPostSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.status(201).json(await feedService.create(req.body, req.user!));
  })
);

feedRouter.patch(
  "/:id",
  requireAuth,
  writeLimiter,
  validate(updatePostSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await feedService.update(req.params.id!, req.body, req.user!));
  })
);

feedRouter.delete(
  "/:id",
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await feedService.remove(req.params.id!, req.user!);
    res.status(204).send();
  })
);

/* -------------------------------------------------------- viewer actions */

feedRouter.post(
  "/:id/like",
  requireAuth,
  writeLimiter,
  validate(z.object({ liked: z.coerce.boolean().default(true) })),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await feedService.setLike(req.params.id!, req.body.liked, req.user!));
  })
);

feedRouter.post(
  "/:id/comments",
  requireAuth,
  writeLimiter,
  validate(feedCommentSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.status(201).json(await feedService.comment(req.params.id!, req.body, req.user!));
  })
);

feedRouter.delete(
  "/comments/:commentId",
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await feedService.removeComment(req.params.commentId!, req.user!);
    res.status(204).send();
  })
);
