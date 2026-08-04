import type { Prisma } from "@prisma/client";
import {
  feedRepository,
  type CommentWithAuthor,
  type PostWithAgency,
} from "../repositories/feed.repository";
import { carRepository } from "../repositories/car.repository";
import { moderationRepository } from "../repositories/negotiation.repository";
import { ForbiddenError, NotFoundError, ValidationError } from "../lib/errors";
import type {
  CreatePostInput,
  FeedCommentInput,
  FeedQuery,
  UpdatePostInput,
} from "../domain/schemas/feed.schema";

export interface Requester {
  id: string;
  role: string;
  agencyId?: string | null;
}

function isPrivileged(requester: Requester): boolean {
  return requester.role === "admin" || requester.role === "superadmin";
}

export function toPostDto(post: PostWithAgency, likedByViewer = false) {
  return {
    id: post.id,
    agencyId: post.agencyId,
    agencyName: post.agency.name,
    agencyLogo: post.agency.logoUrl ?? undefined,
    agencyVerified: post.agency.verified,
    imageUrl: post.imageUrl,
    videoUrl: post.videoUrl ?? undefined,
    title: post.title,
    caption: post.caption ?? undefined,
    carId: post.carId ?? undefined,
    pinned: post.pinned,
    published: post.published,
    likeCount: post.likeCount,
    commentCount: post.commentCount,
    views: post.views,
    /** Scoped to the caller — `false` for an anonymous viewer. */
    likedByViewer,
    createdAt: post.createdAt.toISOString(),
  };
}

export function toCommentDto(comment: CommentWithAuthor) {
  return {
    id: comment.id,
    postId: comment.postId,
    authorId: comment.authorId,
    authorName: comment.author.name,
    text: comment.text,
    createdAt: comment.createdAt.toISOString(),
  };
}

export type PostDto = ReturnType<typeof toPostDto>;

export const feedService = {
  async list(query: FeedQuery, requester?: Requester) {
    const canSeeUnpublished =
      requester !== undefined &&
      ((requester.role === "agency" && requester.agencyId === query.agencyId) ||
        isPrivileged(requester));

    const where: Prisma.MediaFeedPostWhereInput = {
      ...(query.agencyId ? { agencyId: query.agencyId } : {}),
      ...(query.carId ? { carId: query.carId } : {}),
      // Hidden posts stay visible to their owner and to admins only.
      ...(canSeeUnpublished ? {} : { published: true }),
    };

    const { items, total } = await feedRepository.search(where, query);

    // "Liked" is a fact about the viewer, not about the post, so it is
    // resolved per request rather than stored on the row.
    const liked = requester
      ? await feedRepository.likedPostIds(requester.id, items.map((p) => p.id))
      : new Set<string>();

    return {
      items: items.map((post) => toPostDto(post, liked.has(post.id))),
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    };
  },

  async getById(id: string, requester?: Requester) {
    const post = await feedRepository.findById(id);
    if (!post) throw new NotFoundError("Publication introuvable.");

    const isOwner = requester?.role === "agency" && requester.agencyId === post.agencyId;
    if (!post.published && !isOwner && !(requester && isPrivileged(requester))) {
      throw new NotFoundError("Publication introuvable.");
    }

    const liked = requester
      ? (await feedRepository.likedPostIds(requester.id, [post.id])).has(post.id)
      : false;

    const comments = await feedRepository.listComments(post.id);

    return { ...toPostDto(post, liked), comments: comments.map(toCommentDto) };
  },

  async create(input: CreatePostInput, requester: Requester): Promise<PostDto> {
    if (requester.role !== "agency" || !requester.agencyId) {
      throw new ForbiddenError("Seules les agences peuvent publier sur le fil.");
    }

    // A post can only showcase a vehicle the agency actually owns.
    if (input.carId) {
      const car = await carRepository.findById(input.carId);
      if (!car || car.agencyId !== requester.agencyId) {
        throw new ValidationError("Certains champs sont invalides.", {
          carId: ["Ce véhicule n'appartient pas à votre agence."],
        });
      }
    }

    const post = await feedRepository.create({
      agencyId: requester.agencyId,
      // A video-only post still needs a poster frame; the client supplies one
      // or the video URL doubles as it.
      imageUrl: input.imageUrl ?? input.videoUrl!,
      videoUrl: input.videoUrl ?? null,
      title: input.title,
      caption: input.caption ?? null,
      carId: input.carId ?? null,
      pinned: input.pinned,
    });

    return toPostDto(post);
  },

  async update(id: string, input: UpdatePostInput, requester: Requester): Promise<PostDto> {
    const post = await this.loadOwned(id, requester);

    if (input.carId) {
      const car = await carRepository.findById(input.carId);
      if (!car || car.agencyId !== post.agencyId) {
        throw new ValidationError("Certains champs sont invalides.", {
          carId: ["Ce véhicule n'appartient pas à votre agence."],
        });
      }
    }

    const updated = await feedRepository.update(id, {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.caption !== undefined ? { caption: input.caption } : {}),
      ...(input.carId !== undefined ? { carId: input.carId } : {}),
      ...(input.pinned !== undefined ? { pinned: input.pinned } : {}),
      ...(input.published !== undefined ? { published: input.published } : {}),
    });

    return toPostDto(updated);
  },

  async remove(id: string, requester: Requester): Promise<void> {
    await this.loadOwned(id, requester);
    await feedRepository.delete(id);
  },

  /** Toggles the caller's own like. Idempotent in both directions. */
  async setLike(id: string, liked: boolean, requester: Requester) {
    const post = await feedRepository.findById(id);
    if (!post || !post.published) throw new NotFoundError("Publication introuvable.");

    const likeCount = await feedRepository.setLike(id, requester.id, liked);
    return { postId: id, likeCount, likedByViewer: liked };
  },

  async comment(id: string, input: FeedCommentInput, requester: Requester) {
    const post = await feedRepository.findById(id);
    if (!post || !post.published) throw new NotFoundError("Publication introuvable.");

    const blocked = await moderationRepository.isBlockedBetween(requester.id, post.agencyId);
    if (blocked) throw new ForbiddenError("Vous ne pouvez pas commenter cette publication.");

    // The author comes from the token, never from the body.
    const comment = await feedRepository.addComment(id, requester.id, input.text);
    return toCommentDto(comment);
  },

  /** A comment can be removed by its author, the post's agency, or an admin. */
  async removeComment(commentId: string, requester: Requester): Promise<void> {
    const comment = await feedRepository.findComment(commentId);
    if (!comment) throw new NotFoundError("Commentaire introuvable.");

    const isAuthor = comment.authorId === requester.id;
    const isPostOwner = requester.role === "agency" && requester.agencyId === comment.post.agencyId;
    if (!isAuthor && !isPostOwner && !isPrivileged(requester)) {
      throw new ForbiddenError("Vous ne pouvez pas supprimer ce commentaire.");
    }

    await feedRepository.deleteComment(commentId);
  },

  async recordView(id: string): Promise<{ views: number }> {
    const post = await feedRepository.findById(id);
    if (!post || !post.published) throw new NotFoundError("Publication introuvable.");
    const updated = await feedRepository.incrementViews(id);
    return { views: updated.views };
  },

  async loadOwned(id: string, requester: Requester): Promise<PostWithAgency> {
    const post = await feedRepository.findById(id);
    if (!post) throw new NotFoundError("Publication introuvable.");

    const isOwner = requester.role === "agency" && requester.agencyId === post.agencyId;
    if (!isOwner && !isPrivileged(requester)) {
      throw new ForbiddenError("Vous ne pouvez gérer que les publications de votre agence.");
    }
    return post;
  },
};
