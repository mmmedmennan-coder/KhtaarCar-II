import { api } from "./client";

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
  /** Scoped to the signed-in viewer; always false when anonymous. */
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

export interface FeedList {
  items: FeedPost[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface CreatePostInput {
  imageUrl?: string;
  videoUrl?: string;
  title: string;
  caption?: string;
  carId?: string;
  pinned?: boolean;
}

export const feedApi = {
  list: (
    filters: {
      agencyId?: string;
      carId?: string;
      sort?: "recent" | "popular";
      page?: number;
      pageSize?: number;
    } = {}
  ) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined && String(value) !== "") params.set(key, String(value));
    }
    const qs = params.toString();
    return api.get<FeedList>(`/api/feed${qs ? `?${qs}` : ""}`);
  },

  getById: (id: string) => api.get<FeedPostDetail>(`/api/feed/${id}`),

  create: (input: CreatePostInput) => api.post<FeedPost>("/api/feed", input),

  update: (id: string, input: Partial<CreatePostInput> & { published?: boolean }) =>
    api.patch<FeedPost>(`/api/feed/${id}`, input),

  remove: (id: string) => api.delete<void>(`/api/feed/${id}`),

  setLike: (id: string, liked: boolean) =>
    api.post<{ postId: string; likeCount: number; likedByViewer: boolean }>(`/api/feed/${id}/like`, {
      liked,
    }),

  comment: (id: string, text: string) => api.post<FeedComment>(`/api/feed/${id}/comments`, { text }),

  removeComment: (commentId: string) => api.delete<void>(`/api/feed/comments/${commentId}`),

  recordView: (id: string) => api.post<{ views: number }>(`/api/feed/${id}/view`),
};

/**
 * Applies a like locally before the request lands.
 *
 * Split out so the arithmetic is unit-testable: a like must move the count by
 * exactly one in the right direction, and re-liking something already liked
 * must be a no-op rather than a second increment.
 */
export function applyLike(post: FeedPost, liked: boolean): FeedPost {
  if (post.likedByViewer === liked) return post;
  return {
    ...post,
    likedByViewer: liked,
    likeCount: Math.max(0, post.likeCount + (liked ? 1 : -1)),
  };
}
