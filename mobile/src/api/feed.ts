import type { ApiClient } from "./client";

export interface FeedPost {
  id: string;
  agencyId: string;
  agencyName: string;
  agencyLogo?: string;
  agencyVerified: boolean;
  imageUrl: string;
  videoUrl?: string;
  title: string;
  caption?: string;
  carId?: string;
  pinned: boolean;
  published: boolean;
  likeCount: number;
  commentCount: number;
  views: number;
  likedByViewer: boolean;
  createdAt: string;
}

export interface FeedComment {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  text: string;
  createdAt: string;
}

export interface FeedPostDetail extends FeedPost {
  comments: FeedComment[];
}

export function createFeedApi(client: ApiClient) {
  return {
    list: (filters: { agencyId?: string; sort?: "recent" | "popular" } = {}) => {
      const parts = Object.entries(filters)
        .filter(([, v]) => v !== undefined && String(v) !== "")
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
      return client.get<{ items: FeedPost[]; total: number }>(
        `/api/feed${parts.length ? `?${parts.join("&")}` : ""}`
      );
    },

    getById: (id: string) => client.get<FeedPostDetail>(`/api/feed/${id}`),

    setLike: (id: string, liked: boolean) =>
      client.post<{ postId: string; likeCount: number; likedByViewer: boolean }>(
        `/api/feed/${id}/like`,
        { liked }
      ),

    comment: (id: string, text: string) =>
      client.post<FeedComment>(`/api/feed/${id}/comments`, { text }),

    recordView: (id: string) => client.post<{ views: number }>(`/api/feed/${id}/view`),
  };
}

export type FeedApi = ReturnType<typeof createFeedApi>;

/**
 * Applies a like locally before the request lands.
 *
 * Liking something already liked is a no-op, never a second increment, and
 * the count can never go negative — the two ways an optimistic counter
 * usually drifts away from the server.
 */
export function applyLike(post: FeedPost, liked: boolean): FeedPost {
  if (post.likedByViewer === liked) return post;
  return {
    ...post,
    likedByViewer: liked,
    likeCount: Math.max(0, post.likeCount + (liked ? 1 : -1)),
  };
}

export function applyLikeToList(
  posts: readonly FeedPost[],
  postId: string,
  liked: boolean
): FeedPost[] {
  return posts.map((post) => (post.id === postId ? applyLike(post, liked) : post));
}
