import { prisma } from "../lib/prisma";

export const feedRepository = {
  findAll() {
    return prisma.mediaFeedPost.findMany({
      include: { agency: { select: { name: true, logoUrl: true } } },
      orderBy: { createdAt: "desc" },
    });
  },

  findById(id: string) {
    return prisma.mediaFeedPost.findUnique({ where: { id } });
  },

  incrementLikes(id: string, delta: 1 | -1) {
    return prisma.mediaFeedPost.update({ where: { id }, data: { likes: { increment: delta } } });
  },

  addComment(id: string, comment: { user: string; text: string; timestamp: string }) {
    return prisma.$transaction(async (tx) => {
      const post = await tx.mediaFeedPost.findUniqueOrThrow({ where: { id } });
      const comments = Array.isArray(post.comments) ? (post.comments as unknown[]) : [];
      return tx.mediaFeedPost.update({
        where: { id },
        data: { comments: [...comments, comment] as any },
      });
    });
  },
};
