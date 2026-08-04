import type { Agency, FeedComment, MediaFeedPost, Prisma, User } from "@prisma/client";
import { Prisma as PrismaNamespace } from "@prisma/client";
import { prisma } from "../lib/prisma";

/** Postgres unique-constraint violation, as surfaced by Prisma. */
function isUniqueViolation(err: unknown): boolean {
  return err instanceof PrismaNamespace.PrismaClientKnownRequestError && err.code === "P2002";
}

export type PostWithAgency = MediaFeedPost & {
  agency: Pick<Agency, "id" | "name" | "logoUrl" | "verified">;
};

export type CommentWithAuthor = FeedComment & { author: Pick<User, "id" | "name"> };

const include = {
  agency: { select: { id: true, name: true, logoUrl: true, verified: true } },
} satisfies Prisma.MediaFeedPostInclude;

export const feedRepository = {
  findById(id: string): Promise<PostWithAgency | null> {
    return prisma.mediaFeedPost.findUnique({ where: { id }, include });
  },

  async search(
    where: Prisma.MediaFeedPostWhereInput,
    options: { sort: "recent" | "popular"; page: number; pageSize: number }
  ): Promise<{ items: PostWithAgency[]; total: number }> {
    // Pinned posts always float to the top of whatever ordering applies.
    const orderBy: Prisma.MediaFeedPostOrderByWithRelationInput[] =
      options.sort === "popular"
        ? [{ pinned: "desc" }, { likeCount: "desc" }, { createdAt: "desc" }]
        : [{ pinned: "desc" }, { createdAt: "desc" }];

    const [items, total] = await Promise.all([
      prisma.mediaFeedPost.findMany({
        where,
        include,
        orderBy,
        skip: (options.page - 1) * options.pageSize,
        take: options.pageSize,
      }),
      prisma.mediaFeedPost.count({ where }),
    ]);
    return { items, total };
  },

  create(data: Prisma.MediaFeedPostUncheckedCreateInput): Promise<PostWithAgency> {
    return prisma.mediaFeedPost.create({ data, include });
  },

  update(id: string, data: Prisma.MediaFeedPostUpdateInput): Promise<PostWithAgency> {
    return prisma.mediaFeedPost.update({ where: { id }, data, include });
  },

  delete(id: string): Promise<MediaFeedPost> {
    return prisma.mediaFeedPost.delete({ where: { id } });
  },

  /** Which of these posts the given viewer has liked. */
  async likedPostIds(userId: string, postIds: string[]): Promise<Set<string>> {
    if (postIds.length === 0) return new Set();
    const rows = await prisma.feedLike.findMany({
      where: { userId, postId: { in: postIds } },
      select: { postId: true },
    });
    return new Set(rows.map((r) => r.postId));
  },

  /**
   * Likes or unlikes, then recomputes the counter from the join table.
   *
   * Recomputing rather than incrementing means a double-tap, a retry, or two
   * concurrent requests can never drive the count away from the truth.
   */
  async setLike(postId: string, userId: string, liked: boolean): Promise<number> {
    return prisma.$transaction(async (tx) => {
      if (liked) {
        // Two taps landing at once can both pass the upsert's existence check
        // and race to insert. The unique constraint is the real guard; a
        // duplicate-key error here means the row we wanted already exists,
        // which is exactly the state we were asking for.
        try {
          await tx.feedLike.create({ data: { postId, userId } });
        } catch (err) {
          if (!isUniqueViolation(err)) throw err;
        }
      } else {
        await tx.feedLike.deleteMany({ where: { postId, userId } });
      }

      const likeCount = await tx.feedLike.count({ where: { postId } });
      await tx.mediaFeedPost.update({ where: { id: postId }, data: { likeCount } });
      return likeCount;
    });
  },

  async addComment(postId: string, authorId: string, text: string): Promise<CommentWithAuthor> {
    return prisma.$transaction(async (tx) => {
      const comment = await tx.feedComment.create({
        data: { postId, authorId, text },
        include: { author: { select: { id: true, name: true } } },
      });
      const commentCount = await tx.feedComment.count({ where: { postId } });
      await tx.mediaFeedPost.update({ where: { id: postId }, data: { commentCount } });
      return comment;
    });
  },

  async deleteComment(commentId: string): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const comment = await tx.feedComment.delete({ where: { id: commentId } });
      const commentCount = await tx.feedComment.count({ where: { postId: comment.postId } });
      await tx.mediaFeedPost.update({ where: { id: comment.postId }, data: { commentCount } });
    });
  },

  findComment(id: string): Promise<(FeedComment & { post: MediaFeedPost }) | null> {
    return prisma.feedComment.findUnique({ where: { id }, include: { post: true } });
  },

  listComments(postId: string, take = 50): Promise<CommentWithAuthor[]> {
    return prisma.feedComment.findMany({
      where: { postId },
      include: { author: { select: { id: true, name: true } } },
      orderBy: { createdAt: "asc" },
      take,
    });
  },

  incrementViews(id: string): Promise<MediaFeedPost> {
    return prisma.mediaFeedPost.update({ where: { id }, data: { views: { increment: 1 } } });
  },
};
