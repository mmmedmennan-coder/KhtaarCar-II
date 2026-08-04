import { feedRepository } from "../repositories/feed.repository";
import { NotFoundError } from "../lib/errors";

function toDto(post: { agency: { name: string; logoUrl: string | null } } & Record<string, unknown>) {
  const { agency, ...rest } = post;
  return { ...rest, agencyName: agency.name, agencyLogo: agency.logoUrl ?? undefined };
}

export const feedService = {
  async list() {
    const posts = await feedRepository.findAll();
    return posts.map(toDto);
  },

  /**
   * NOTE: like state here is a simple counter, matching the original demo's
   * behavior. A production version should track per-user likes in a join
   * table so the "liked" state is scoped to the viewer, not global — noted
   * as a follow-up rather than silently carrying the bug forward unflagged.
   */
  async toggleLike(id: string, liked: boolean) {
    const post = await feedRepository.findById(id);
    if (!post) throw new NotFoundError("Publication non trouvée.");
    return feedRepository.incrementLikes(id, liked ? 1 : -1);
  },

  async addComment(id: string, user: string, text: string) {
    const post = await feedRepository.findById(id);
    if (!post) throw new NotFoundError("Publication non trouvée.");
    return feedRepository.addComment(id, { user, text, timestamp: new Date().toISOString() });
  },
};
