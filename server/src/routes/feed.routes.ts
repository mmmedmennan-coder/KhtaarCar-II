import { Router } from "express";
import { feedService } from "../services/feed.service";
import { validate } from "../middleware/validate";
import { requireAuth } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { feedCommentSchema } from "../domain/schemas/feed.schema";

export const feedRouter = Router();

feedRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    res.json(await feedService.list());
  })
);

feedRouter.post(
  "/:id/like",
  requireAuth,
  asyncHandler(async (req, res) => {
    const liked = req.body?.liked !== false;
    res.json(await feedService.toggleLike(req.params.id, liked));
  })
);

feedRouter.post(
  "/:id/comment",
  requireAuth,
  validate(feedCommentSchema),
  asyncHandler(async (req, res) => {
    res.json(await feedService.addComment(req.params.id, req.body.user, req.body.text));
  })
);
