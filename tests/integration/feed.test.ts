import { describe, expect, it } from "vitest";
import { agent, createActor, createCar, db, type TestActor } from "../support/api";

const POST = {
  imageUrl: "https://cdn.khtaarcar.test/reel.jpg",
  title: "Notre nouvelle Duster",
};

async function verifiedRenter(): Promise<TestActor> {
  const renter = await createActor("renter");
  await db.user.update({ where: { id: renter.id }, data: { emailVerifiedAt: new Date() } });
  return renter;
}

async function agencyWithPost(overrides: Record<string, unknown> = {}) {
  const owner = await createActor("agency");
  const res = await agent()
    .post("/api/feed")
    .set(owner.auth)
    .send({ ...POST, ...overrides });
  expect(res.status).toBe(201);
  return { owner, post: res.body };
}

describe("POST /api/feed", () => {
  it("lets an agency publish a post", async () => {
    const { post } = await agencyWithPost();

    expect(post.title).toBe("Notre nouvelle Duster");
    expect(post.published).toBe(true);
    expect(post.likeCount).toBe(0);
    expect(post.commentCount).toBe(0);
  });

  it("accepts a video-only post", async () => {
    const owner = await createActor("agency");

    const res = await agent()
      .post("/api/feed")
      .set(owner.auth)
      .send({ videoUrl: "https://cdn.khtaarcar.test/reel.mp4", title: "Notre reel" });

    expect(res.status).toBe(201);
    expect(res.body.videoUrl).toContain("reel.mp4");
  });

  it("requires a photo or a video", async () => {
    const owner = await createActor("agency");
    const res = await agent().post("/api/feed").set(owner.auth).send({ title: "Sans média" });

    expect(res.status).toBe(422);
  });

  it("rejects insecure media links", async () => {
    const owner = await createActor("agency");
    const res = await agent()
      .post("/api/feed")
      .set(owner.auth)
      .send({ imageUrl: "http://cdn.khtaarcar.test/x.jpg", title: "Insecure" });

    expect(res.status).toBe(422);
  });

  it("refuses a renter", async () => {
    const renter = await verifiedRenter();
    expect((await agent().post("/api/feed").set(renter.auth).send(POST)).status).toBe(403);
  });

  it("only lets a post showcase the agency's own vehicle", async () => {
    const owner = await createActor("agency");
    const otherAgency = await createActor("agency");
    const foreignCar = await createCar(otherAgency.agencyId!);

    const res = await agent()
      .post("/api/feed")
      .set(owner.auth)
      .send({ ...POST, carId: foreignCar.id });

    expect(res.status).toBe(422);
    expect(res.body.details).toHaveProperty("carId");
  });

  it("accepts the agency's own vehicle", async () => {
    const owner = await createActor("agency");
    const car = await createCar(owner.agencyId!);

    const res = await agent()
      .post("/api/feed")
      .set(owner.auth)
      .send({ ...POST, carId: car.id });

    expect(res.status).toBe(201);
    expect(res.body.carId).toBe(car.id);
  });
});

describe("GET /api/feed", () => {
  it("is public", async () => {
    await agencyWithPost();
    const res = await agent().get("/api/feed");

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
  });

  it("reports likedByViewer as false for an anonymous visitor", async () => {
    await agencyWithPost();
    const res = await agent().get("/api/feed");
    expect(res.body.items[0].likedByViewer).toBe(false);
  });

  it("scopes likedByViewer to the caller, not to everyone", async () => {
    const { post } = await agencyWithPost();
    const liker = await verifiedRenter();
    const bystander = await verifiedRenter();

    await agent().post(`/api/feed/${post.id}/like`).set(liker.auth).send({ liked: true });

    const asLiker = await agent().get("/api/feed").set(liker.auth);
    const asBystander = await agent().get("/api/feed").set(bystander.auth);

    expect(asLiker.body.items[0].likedByViewer).toBe(true);
    expect(asBystander.body.items[0].likedByViewer).toBe(false);
    // The count itself is shared, and is 1 for both.
    expect(asBystander.body.items[0].likeCount).toBe(1);
  });

  it("filters by agency and by car", async () => {
    const { owner } = await agencyWithPost();
    const car = await createCar(owner.agencyId!);
    await agent()
      .post("/api/feed")
      .set(owner.auth)
      .send({ ...POST, title: "Avec voiture", carId: car.id });
    await agencyWithPost(); // a second agency

    expect((await agent().get(`/api/feed?agencyId=${owner.agencyId}`)).body.items).toHaveLength(2);
    expect((await agent().get(`/api/feed?carId=${car.id}`)).body.items).toHaveLength(1);
  });

  it("floats pinned posts to the top", async () => {
    const { owner } = await agencyWithPost({ title: "Ancien" });
    await agent()
      .post("/api/feed")
      .set(owner.auth)
      .send({ ...POST, title: "Épinglé", pinned: true });
    await agent().post("/api/feed").set(owner.auth).send({ ...POST, title: "Récent" });

    const res = await agent().get(`/api/feed?agencyId=${owner.agencyId}`);
    expect(res.body.items[0].title).toBe("Épinglé");
  });

  it("sorts by popularity when asked", async () => {
    const { owner, post } = await agencyWithPost({ title: "Populaire" });
    await agent().post("/api/feed").set(owner.auth).send({ ...POST, title: "Discret" });

    const liker = await verifiedRenter();
    await agent().post(`/api/feed/${post.id}/like`).set(liker.auth).send({ liked: true });

    const res = await agent().get(`/api/feed?agencyId=${owner.agencyId}&sort=popular`);
    expect(res.body.items[0].title).toBe("Populaire");
  });

  it("hides an unpublished post from the public but not from its owner", async () => {
    const { owner, post } = await agencyWithPost();
    await agent().patch(`/api/feed/${post.id}`).set(owner.auth).send({ published: false });

    expect((await agent().get("/api/feed")).body.items).toHaveLength(0);
    expect(
      (await agent().get(`/api/feed?agencyId=${owner.agencyId}`).set(owner.auth)).body.items
    ).toHaveLength(1);
  });

  it("paginates", async () => {
    const { owner } = await agencyWithPost();
    for (let i = 0; i < 3; i++) {
      await agent().post("/api/feed").set(owner.auth).send({ ...POST, title: `Post ${i}` });
    }

    const res = await agent().get("/api/feed?pageSize=2&page=1");
    expect(res.body.items).toHaveLength(2);
    expect(res.body.total).toBe(4);
  });
});

describe("likes", () => {
  it("counts one like per user, however many times they tap", async () => {
    const { post } = await agencyWithPost();
    const liker = await verifiedRenter();

    for (let i = 0; i < 3; i++) {
      await agent().post(`/api/feed/${post.id}/like`).set(liker.auth).send({ liked: true });
    }

    const res = await agent().get(`/api/feed/${post.id}`);
    expect(res.body.likeCount).toBe(1);
    expect(await db.feedLike.count({ where: { postId: post.id } })).toBe(1);
  });

  it("unlikes, and never drives the count below zero", async () => {
    const { post } = await agencyWithPost();
    const liker = await verifiedRenter();

    await agent().post(`/api/feed/${post.id}/like`).set(liker.auth).send({ liked: true });
    await agent().post(`/api/feed/${post.id}/like`).set(liker.auth).send({ liked: false });
    // Unliking again is a no-op, not a negative count.
    await agent().post(`/api/feed/${post.id}/like`).set(liker.auth).send({ liked: false });

    const res = await agent().get(`/api/feed/${post.id}`);
    expect(res.body.likeCount).toBe(0);
  });

  it("adds up across users", async () => {
    const { post } = await agencyWithPost();
    for (let i = 0; i < 3; i++) {
      const liker = await verifiedRenter();
      await agent().post(`/api/feed/${post.id}/like`).set(liker.auth).send({ liked: true });
    }

    expect((await agent().get(`/api/feed/${post.id}`)).body.likeCount).toBe(3);
  });

  it("survives concurrent taps without corrupting the count", async () => {
    const { post } = await agencyWithPost();
    const liker = await verifiedRenter();

    await Promise.all(
      Array.from({ length: 4 }, () =>
        agent().post(`/api/feed/${post.id}/like`).set(liker.auth).send({ liked: true })
      )
    );

    const stored = await db.mediaFeedPost.findUnique({ where: { id: post.id } });
    expect(stored!.likeCount).toBe(await db.feedLike.count({ where: { postId: post.id } }));
    expect(stored!.likeCount).toBe(1);
  });

  it("requires authentication", async () => {
    const { post } = await agencyWithPost();
    expect((await agent().post(`/api/feed/${post.id}/like`).send({ liked: true })).status).toBe(401);
  });
});

describe("comments", () => {
  it("attributes a comment to the signed-in user, ignoring any name sent", async () => {
    const { post } = await agencyWithPost();
    const commenter = await verifiedRenter();

    const res = await agent()
      .post(`/api/feed/${post.id}/comments`)
      .set(commenter.auth)
      .send({ text: "Superbe véhicule !", user: "Quelqu'un d'autre", authorName: "Usurpateur" });

    expect(res.status).toBe(201);
    expect(res.body.authorId).toBe(commenter.id);
    expect(res.body.authorName).not.toBe("Usurpateur");
  });

  it("keeps the comment count in step", async () => {
    const { post } = await agencyWithPost();
    const commenter = await verifiedRenter();

    await agent().post(`/api/feed/${post.id}/comments`).set(commenter.auth).send({ text: "Un" });
    await agent().post(`/api/feed/${post.id}/comments`).set(commenter.auth).send({ text: "Deux" });

    const res = await agent().get(`/api/feed/${post.id}`);
    expect(res.body.commentCount).toBe(2);
    expect(res.body.comments).toHaveLength(2);
  });

  it("rejects an empty or overlong comment", async () => {
    const { post } = await agencyWithPost();
    const commenter = await verifiedRenter();

    expect(
      (await agent().post(`/api/feed/${post.id}/comments`).set(commenter.auth).send({ text: "  " }))
        .status
    ).toBe(422);
    expect(
      (await agent()
        .post(`/api/feed/${post.id}/comments`)
        .set(commenter.auth)
        .send({ text: "x".repeat(600) })).status
    ).toBe(422);
  });

  it("refuses a comment from a blocked user", async () => {
    const { owner, post } = await agencyWithPost();
    const commenter = await verifiedRenter();
    await db.block.create({ data: { blockerId: owner.agencyId!, blockedId: commenter.id } });

    const res = await agent()
      .post(`/api/feed/${post.id}/comments`)
      .set(commenter.auth)
      .send({ text: "Bonjour" });

    expect(res.status).toBe(403);
  });

  it("lets the author delete their own comment", async () => {
    const { post } = await agencyWithPost();
    const commenter = await verifiedRenter();
    const created = await agent()
      .post(`/api/feed/${post.id}/comments`)
      .set(commenter.auth)
      .send({ text: "À supprimer" });

    const res = await agent()
      .delete(`/api/feed/comments/${created.body.id}`)
      .set(commenter.auth);

    expect(res.status).toBe(204);
    expect((await agent().get(`/api/feed/${post.id}`)).body.commentCount).toBe(0);
  });

  it("lets the post's agency moderate a comment", async () => {
    const { owner, post } = await agencyWithPost();
    const commenter = await verifiedRenter();
    const created = await agent()
      .post(`/api/feed/${post.id}/comments`)
      .set(commenter.auth)
      .send({ text: "Contenu à modérer" });

    expect((await agent().delete(`/api/feed/comments/${created.body.id}`).set(owner.auth)).status).toBe(
      204
    );
  });

  it("refuses deletion by an unrelated user", async () => {
    const { post } = await agencyWithPost();
    const commenter = await verifiedRenter();
    const stranger = await verifiedRenter();
    const created = await agent()
      .post(`/api/feed/${post.id}/comments`)
      .set(commenter.auth)
      .send({ text: "Mon commentaire" });

    expect(
      (await agent().delete(`/api/feed/comments/${created.body.id}`).set(stranger.auth)).status
    ).toBe(403);
  });
});

describe("post management", () => {
  it("lets the owning agency edit and pin a post", async () => {
    const { owner, post } = await agencyWithPost();

    const res = await agent()
      .patch(`/api/feed/${post.id}`)
      .set(owner.auth)
      .send({ title: "Titre révisé", pinned: true });

    expect(res.status).toBe(200);
    expect(res.body.title).toBe("Titre révisé");
    expect(res.body.pinned).toBe(true);
  });

  it("stops another agency editing or deleting it", async () => {
    const { post } = await agencyWithPost();
    const intruder = await createActor("agency");

    expect((await agent().patch(`/api/feed/${post.id}`).set(intruder.auth).send({ title: "Titre pirate" })).status).toBe(403);
    expect((await agent().delete(`/api/feed/${post.id}`).set(intruder.auth)).status).toBe(403);
  });

  it("deletes a post and everything hanging off it", async () => {
    const { owner, post } = await agencyWithPost();
    const commenter = await verifiedRenter();
    await agent().post(`/api/feed/${post.id}/like`).set(commenter.auth).send({ liked: true });
    await agent().post(`/api/feed/${post.id}/comments`).set(commenter.auth).send({ text: "Salut" });

    expect((await agent().delete(`/api/feed/${post.id}`).set(owner.auth)).status).toBe(204);
    expect(await db.feedLike.count()).toBe(0);
    expect(await db.feedComment.count()).toBe(0);
  });

  it("rejects an empty patch", async () => {
    const { owner, post } = await agencyWithPost();
    expect((await agent().patch(`/api/feed/${post.id}`).set(owner.auth).send({})).status).toBe(422);
  });

  it("404s for an unknown post", async () => {
    expect((await agent().get("/api/feed/nope")).status).toBe(404);
  });
});

describe("views", () => {
  it("counts a view", async () => {
    const { post } = await agencyWithPost();

    await agent().post(`/api/feed/${post.id}/view`);
    const res = await agent().post(`/api/feed/${post.id}/view`);

    expect(res.body.views).toBe(2);
  });

  it("404s on an unpublished post", async () => {
    const { owner, post } = await agencyWithPost();
    await agent().patch(`/api/feed/${post.id}`).set(owner.auth).send({ published: false });

    expect((await agent().post(`/api/feed/${post.id}/view`)).status).toBe(404);
  });
});
