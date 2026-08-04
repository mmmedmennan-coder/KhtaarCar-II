import { describe, expect, it } from "vitest";
import { applyLike, applyLikeToList, type FeedPost } from "../../../mobile/src/api/feed";

function post(overrides: Partial<FeedPost> & { id: string }): FeedPost {
  return {
    agencyId: "agency-1",
    agencyName: "Atlas Cars",
    agencyVerified: true,
    imageUrl: "https://cdn.test/a.jpg",
    title: "Notre Duster",
    pinned: false,
    published: true,
    likeCount: 0,
    commentCount: 0,
    views: 0,
    likedByViewer: false,
    createdAt: "2026-08-10T12:00:00Z",
    ...overrides,
  } as FeedPost;
}

describe("applyLike", () => {
  it("likes: sets the flag and adds one", () => {
    const result = applyLike(post({ id: "a", likeCount: 3 }), true);
    expect(result.likedByViewer).toBe(true);
    expect(result.likeCount).toBe(4);
  });

  it("unlikes: clears the flag and removes one", () => {
    const result = applyLike(post({ id: "a", likeCount: 3, likedByViewer: true }), false);
    expect(result.likedByViewer).toBe(false);
    expect(result.likeCount).toBe(2);
  });

  it("is a no-op when the state already matches", () => {
    // Liking something already liked must not double-count — the classic way
    // an optimistic counter drifts away from the server.
    const already = post({ id: "a", likeCount: 3, likedByViewer: true });
    expect(applyLike(already, true)).toBe(already);

    const never = post({ id: "a", likeCount: 3, likedByViewer: false });
    expect(applyLike(never, false)).toBe(never);
  });

  it("never produces a negative count", () => {
    const result = applyLike(post({ id: "a", likeCount: 0, likedByViewer: true }), false);
    expect(result.likeCount).toBe(0);
  });

  it("does not mutate the input", () => {
    const original = post({ id: "a", likeCount: 3 });
    applyLike(original, true);
    expect(original.likeCount).toBe(3);
    expect(original.likedByViewer).toBe(false);
  });

  it("round-trips back to the starting state", () => {
    const start = post({ id: "a", likeCount: 5 });
    const there = applyLike(start, true);
    const back = applyLike(there, false);
    expect(back.likeCount).toBe(start.likeCount);
    expect(back.likedByViewer).toBe(start.likedByViewer);
  });
});

describe("applyLikeToList", () => {
  it("touches only the matching post", () => {
    const list = [post({ id: "a", likeCount: 1 }), post({ id: "b", likeCount: 7 })];
    const result = applyLikeToList(list, "a", true);

    expect(result[0]!.likeCount).toBe(2);
    expect(result[1]!.likeCount).toBe(7);
    expect(result[1]).toBe(list[1]);
  });

  it("ignores an id that isn't in the list", () => {
    const list = [post({ id: "a", likeCount: 1 })];
    expect(applyLikeToList(list, "missing", true)[0]!.likeCount).toBe(1);
  });

  it("preserves order", () => {
    const list = [post({ id: "a" }), post({ id: "b" }), post({ id: "c" })];
    expect(applyLikeToList(list, "b", true).map((p) => p.id)).toEqual(["a", "b", "c"]);
  });
});
