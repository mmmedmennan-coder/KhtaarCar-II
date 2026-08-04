import { beforeEach, describe, expect, it } from "vitest";
import { agent, createActor, db, DEFAULT_PASSWORD } from "../support/api";
import { InMemoryNotifier, setNotifier } from "../../server/src/lib/notifier";

const notifier = new InMemoryNotifier();
setNotifier(notifier);

beforeEach(() => notifier.reset());

const renterSignup = {
  email: "yasmine@khtaarcar.test",
  password: "Passw0rd!",
  name: "Yasmine Bennani",
  phone: "0612345678",
};

/** Pulls the 6-digit code out of the message the notifier captured. */
function lastCode(channel: "email" | "sms" = "email"): string {
  const box = channel === "email" ? notifier.emails : notifier.sms;
  const body = box.at(-1)?.body ?? "";
  return /\b(\d{6})\b/.exec(body)?.[1] ?? "";
}

/** Reads the refresh cookie out of a supertest response. */
function refreshCookie(res: { headers: Record<string, unknown> }): string | undefined {
  const raw = res.headers["set-cookie"] as string[] | undefined;
  return raw?.find((c) => c.startsWith("khtaarcar_refresh="));
}

describe("POST /api/auth/register", () => {
  it("creates a renter, returns a session, and never echoes the password", async () => {
    const res = await agent().post("/api/auth/register").send(renterSignup);

    expect(res.status).toBe(201);
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.refreshToken).toBeTruthy();
    expect(res.body.user).toMatchObject({
      email: "yasmine@khtaarcar.test",
      role: "renter",
      verified: false,
      status: "pending",
    });
    expect(JSON.stringify(res.body)).not.toContain("Passw0rd!");
    expect(res.body.user).not.toHaveProperty("passwordHash");
  });

  it("normalises the phone number to the international form", async () => {
    const res = await agent().post("/api/auth/register").send(renterSignup);
    expect(res.body.user.phone).toBe("+212612345678");
  });

  it("sets an httpOnly refresh cookie scoped to /api/auth", async () => {
    const res = await agent().post("/api/auth/register").send(renterSignup);
    const cookie = refreshCookie(res);

    expect(cookie).toBeDefined();
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Path=/api/auth");
    expect(cookie).toContain("SameSite=Lax");
  });

  it("stores a bcrypt hash, never the password itself", async () => {
    await agent().post("/api/auth/register").send(renterSignup);
    const user = await db.user.findUnique({ where: { email: renterSignup.email } });

    expect(user?.passwordHash).toBeTruthy();
    expect(user?.passwordHash).not.toBe(renterSignup.password);
    expect(user?.passwordHash?.startsWith("$2")).toBe(true);
  });

  it("sends a verification e-mail on signup", async () => {
    await agent().post("/api/auth/register").send(renterSignup);

    expect(notifier.emails).toHaveLength(1);
    expect(notifier.emails[0]!.to).toBe(renterSignup.email);
    expect(lastCode()).toMatch(/^\d{6}$/);
  });

  it("rejects a duplicate e-mail with 409", async () => {
    await agent().post("/api/auth/register").send(renterSignup);
    const res = await agent().post("/api/auth/register").send(renterSignup);

    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/déjà utilisé/i);
  });

  it("treats e-mails case-insensitively when detecting duplicates", async () => {
    await agent().post("/api/auth/register").send(renterSignup);
    const res = await agent()
      .post("/api/auth/register")
      .send({ ...renterSignup, email: "YASMINE@KhtaarCar.test" });

    expect(res.status).toBe(409);
  });

  it("returns 422 with per-field details for invalid input", async () => {
    const res = await agent()
      .post("/api/auth/register")
      .send({ email: "not-an-email", password: "weak", name: "A", phone: "123" });

    expect(res.status).toBe(422);
    expect(res.body.details).toHaveProperty("email");
    expect(res.body.details).toHaveProperty("password");
    expect(res.body.details).toHaveProperty("phone");
  });

  it("refuses a self-assigned admin role", async () => {
    const res = await agent()
      .post("/api/auth/register")
      .send({ ...renterSignup, role: "superadmin" });

    expect(res.status).toBe(422);
    expect(await db.user.count({ where: { role: "superadmin" } })).toBe(0);
  });

  it("creates the agency and the owner together for an agency signup", async () => {
    const res = await agent().post("/api/auth/register").send({
      ...renterSignup,
      role: "agency",
      agencyName: "Atlas Cars",
      agencyCity: "Marrakech",
    });

    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe("agency");
    expect(res.body.user.agencyId).toBeTruthy();
    expect(res.body.user.agencyName).toBe("Atlas Cars");

    const agency = await db.agency.findUnique({ where: { id: res.body.user.agencyId } });
    expect(agency).toMatchObject({ name: "Atlas Cars", city: "Marrakech", verified: false, status: "pending" });
  });

  it("leaves no orphan agency when the user insert fails", async () => {
    await agent().post("/api/auth/register").send(renterSignup);
    // Same e-mail, so the user insert is rejected after the agency would
    // have been created — the transaction must roll both back.
    await agent().post("/api/auth/register").send({
      ...renterSignup,
      role: "agency",
      agencyName: "Ghost Cars",
      agencyCity: "Fès",
    });

    expect(await db.agency.count({ where: { name: "Ghost Cars" } })).toBe(0);
  });
});

describe("POST /api/auth/login", () => {
  it("issues a session for correct credentials", async () => {
    const actor = await createActor("renter");
    const res = await agent()
      .post("/api/auth/login")
      .send({ email: actor.email, password: DEFAULT_PASSWORD });

    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.user.id).toBe(actor.id);
  });

  it("gives the same 401 for a wrong password and an unknown e-mail", async () => {
    const actor = await createActor("renter");

    const wrongPassword = await agent()
      .post("/api/auth/login")
      .send({ email: actor.email, password: "Wrong123!" });
    const unknownEmail = await agent()
      .post("/api/auth/login")
      .send({ email: "nobody@khtaarcar.test", password: "Wrong123!" });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    // Identical wording, or login becomes an account-enumeration oracle.
    expect(wrongPassword.body.message).toBe(unknownEmail.body.message);
  });

  it("refuses a suspended account and explains why", async () => {
    const actor = await createActor("renter");
    await db.user.update({
      where: { id: actor.id },
      data: { status: "suspended", suspendedReason: "Documents frauduleux" },
    });

    const res = await agent()
      .post("/api/auth/login")
      .send({ email: actor.email, password: DEFAULT_PASSWORD });

    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/Documents frauduleux/);
  });

  it("records the session so it can be listed and revoked", async () => {
    const actor = await createActor("renter");
    await agent().post("/api/auth/login").send({ email: actor.email, password: DEFAULT_PASSWORD });

    const sessions = await db.refreshToken.findMany({ where: { userId: actor.id } });
    expect(sessions).toHaveLength(1);
    // Only the hash is persisted — a DB dump must not yield live sessions.
    expect(sessions[0]!.tokenHash).toHaveLength(64);
  });
});

describe("POST /api/auth/refresh", () => {
  async function loginAndGetTokens() {
    const actor = await createActor("renter");
    const res = await agent()
      .post("/api/auth/login")
      .send({ email: actor.email, password: DEFAULT_PASSWORD });
    return { actor, refreshToken: res.body.refreshToken as string, cookie: refreshCookie(res)! };
  }

  it("accepts the token from the request body (native client)", async () => {
    const { refreshToken } = await loginAndGetTokens();
    const res = await agent().post("/api/auth/refresh").send({ refreshToken });

    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeTruthy();
  });

  it("accepts the token from the cookie (browser client)", async () => {
    const { cookie } = await loginAndGetTokens();
    const res = await agent().post("/api/auth/refresh").set("Cookie", cookie).send({});

    expect(res.status).toBe(200);
  });

  it("rotates the token — the old one stops working", async () => {
    const { refreshToken } = await loginAndGetTokens();
    const first = await agent().post("/api/auth/refresh").send({ refreshToken });

    expect(first.body.refreshToken).not.toBe(refreshToken);

    const replay = await agent().post("/api/auth/refresh").send({ refreshToken });
    expect(replay.status).toBe(401);
  });

  it("revokes the whole family when a rotated token is replayed", async () => {
    const { actor, refreshToken } = await loginAndGetTokens();
    const rotated = await agent().post("/api/auth/refresh").send({ refreshToken });

    // Someone replays the stolen original: we can't tell attacker from
    // victim, so every session dies and both must log in again.
    await agent().post("/api/auth/refresh").send({ refreshToken });

    const successor = await agent()
      .post("/api/auth/refresh")
      .send({ refreshToken: rotated.body.refreshToken });
    expect(successor.status).toBe(401);

    const live = await db.refreshToken.count({ where: { userId: actor.id, revokedAt: null } });
    expect(live).toBe(0);
  });

  it("rejects an unknown token", async () => {
    const res = await agent().post("/api/auth/refresh").send({ refreshToken: "a".repeat(43) });
    expect(res.status).toBe(401);
  });

  it("rejects an access token presented as a refresh token", async () => {
    const actor = await createActor("renter");
    const res = await agent().post("/api/auth/refresh").send({ refreshToken: actor.token });
    expect(res.status).toBe(401);
  });

  it("rejects an expired refresh token", async () => {
    const { refreshToken } = await loginAndGetTokens();
    await db.refreshToken.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });

    const res = await agent().post("/api/auth/refresh").send({ refreshToken });
    expect(res.status).toBe(401);
  });

  it("401s with no token at all", async () => {
    const res = await agent().post("/api/auth/refresh").send({});
    expect(res.status).toBe(401);
  });
});

describe("logout", () => {
  it("revokes the presented session and clears the cookie", async () => {
    const actor = await createActor("renter");
    const login = await agent()
      .post("/api/auth/login")
      .send({ email: actor.email, password: DEFAULT_PASSWORD });

    const res = await agent()
      .post("/api/auth/logout")
      .send({ refreshToken: login.body.refreshToken });

    expect(res.status).toBe(204);
    const replay = await agent()
      .post("/api/auth/refresh")
      .send({ refreshToken: login.body.refreshToken });
    expect(replay.status).toBe(401);
  });

  it("is a no-op for an unknown token rather than an error", async () => {
    const res = await agent().post("/api/auth/logout").send({ refreshToken: "z".repeat(43) });
    expect(res.status).toBe(204);
  });

  it("logout-all kills every device", async () => {
    const actor = await createActor("renter");
    await agent().post("/api/auth/login").send({ email: actor.email, password: DEFAULT_PASSWORD });
    await agent().post("/api/auth/login").send({ email: actor.email, password: DEFAULT_PASSWORD });

    const res = await agent().post("/api/auth/logout-all").set(actor.auth);

    expect(res.status).toBe(200);
    expect(res.body.revoked).toBe(2);
    expect(await db.refreshToken.count({ where: { userId: actor.id, revokedAt: null } })).toBe(0);
  });

  it("logout-all requires authentication", async () => {
    const res = await agent().post("/api/auth/logout-all");
    expect(res.status).toBe(401);
  });
});

describe("two-step verification", () => {
  it("sends a code and masks the destination in the response", async () => {
    const actor = await createActor("renter", { email: "yasmine@khtaarcar.test" });

    const res = await agent().post("/api/auth/verify/request").set(actor.auth).send({ channel: "email" });

    expect(res.status).toBe(200);
    expect(res.body.sentTo).toBe("y••••••@khtaarcar.test");
    // The plaintext code must never come back in the HTTP response.
    expect(JSON.stringify(res.body)).not.toContain(lastCode());
  });

  it("confirms a valid code and marks the channel verified", async () => {
    const actor = await createActor("renter");
    await agent().post("/api/auth/verify/request").set(actor.auth).send({ channel: "email" });

    const res = await agent()
      .post("/api/auth/verify/confirm")
      .set(actor.auth)
      .send({ channel: "email", code: lastCode() });

    expect(res.status).toBe(200);
    expect(res.body.emailVerified).toBe(true);
  });

  it("rejects a wrong code and counts the attempt", async () => {
    const actor = await createActor("renter");
    await agent().post("/api/auth/verify/request").set(actor.auth).send({ channel: "email" });

    const res = await agent()
      .post("/api/auth/verify/confirm")
      .set(actor.auth)
      .send({ channel: "email", code: "000000" });

    expect(res.status).toBe(401);
    const record = await db.verificationCode.findFirst({ where: { userId: actor.id } });
    expect(record?.attempts).toBe(1);
  });

  it("burns the code after too many wrong guesses", async () => {
    const actor = await createActor("renter");
    await agent().post("/api/auth/verify/request").set(actor.auth).send({ channel: "email" });
    const code = lastCode();

    for (let i = 0; i < 5; i++) {
      await agent()
        .post("/api/auth/verify/confirm")
        .set(actor.auth)
        .send({ channel: "email", code: "000000" });
    }

    // Even the *correct* code is now dead — brute force must not pay off.
    const res = await agent()
      .post("/api/auth/verify/confirm")
      .set(actor.auth)
      .send({ channel: "email", code });
    expect(res.status).toBe(401);
  });

  it("cannot reuse a code that already succeeded", async () => {
    const actor = await createActor("renter");
    await agent().post("/api/auth/verify/request").set(actor.auth).send({ channel: "email" });
    const code = lastCode();

    await agent().post("/api/auth/verify/confirm").set(actor.auth).send({ channel: "email", code });
    const replay = await agent()
      .post("/api/auth/verify/confirm")
      .set(actor.auth)
      .send({ channel: "email", code });

    expect(replay.status).toBe(401);
  });

  it("supersedes the previous code when a new one is requested", async () => {
    const actor = await createActor("renter");
    await agent().post("/api/auth/verify/request").set(actor.auth).send({ channel: "email" });
    const firstCode = lastCode();

    await agent().post("/api/auth/verify/request").set(actor.auth).send({ channel: "email" });

    const res = await agent()
      .post("/api/auth/verify/confirm")
      .set(actor.auth)
      .send({ channel: "email", code: firstCode });
    expect(res.status).toBe(401);
  });

  it("rejects an expired code", async () => {
    const actor = await createActor("renter");
    await agent().post("/api/auth/verify/request").set(actor.auth).send({ channel: "email" });
    const code = lastCode();
    await db.verificationCode.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });

    const res = await agent()
      .post("/api/auth/verify/confirm")
      .set(actor.auth)
      .send({ channel: "email", code });
    expect(res.status).toBe(401);
  });

  it("stops sending after five codes in an hour", async () => {
    const actor = await createActor("renter");
    for (let i = 0; i < 5; i++) {
      const ok = await agent().post("/api/auth/verify/request").set(actor.auth).send({ channel: "email" });
      expect(ok.status).toBe(200);
    }

    const blocked = await agent()
      .post("/api/auth/verify/request")
      .set(actor.auth)
      .send({ channel: "email" });
    expect(blocked.status).toBe(429);
  });

  it("sends an SMS when the sms channel is chosen", async () => {
    const actor = await createActor("renter");
    const res = await agent().post("/api/auth/verify/request").set(actor.auth).send({ channel: "sms" });

    expect(res.status).toBe(200);
    expect(notifier.sms).toHaveLength(1);
    expect(notifier.emails).toHaveLength(0);
  });

  it("stores only a hash of the code", async () => {
    const actor = await createActor("renter");
    await agent().post("/api/auth/verify/request").set(actor.auth).send({ channel: "email" });

    const record = await db.verificationCode.findFirst({ where: { userId: actor.id } });
    expect(record?.codeHash).toHaveLength(64);
    expect(record?.codeHash).not.toContain(lastCode());
  });
});

describe("GET /api/auth/me", () => {
  it("returns the profile plus derived capabilities", async () => {
    const actor = await createActor("renter");
    const res = await agent().get("/api/auth/me").set(actor.auth);

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(actor.id);
    expect(res.body.capabilities).toBeDefined();
    expect(res.body).not.toHaveProperty("passwordHash");
  });

  it("401s without a token", async () => {
    expect((await agent().get("/api/auth/me")).status).toBe(401);
  });

  it("401s on a malformed or tampered token", async () => {
    for (const header of ["Bearer nonsense", "Bearer a.b.c", "Token abc"]) {
      const res = await agent().get("/api/auth/me").set("Authorization", header);
      expect(res.status, header).toBe(401);
    }
  });
});

describe("PATCH /api/auth/me", () => {
  it("updates the display name", async () => {
    const actor = await createActor("renter");
    const res = await agent().patch("/api/auth/me").set(actor.auth).send({ name: "Nouveau Nom" });

    expect(res.status).toBe(200);
    expect(res.body.name).toBe("Nouveau Nom");
  });

  it("un-verifies the phone when the number changes", async () => {
    const actor = await createActor("renter");
    await db.user.update({ where: { id: actor.id }, data: { phoneVerifiedAt: new Date() } });

    const res = await agent().patch("/api/auth/me").set(actor.auth).send({ phone: "0699887766" });

    expect(res.body.phone).toBe("+212699887766");
    expect(res.body.phoneVerified).toBe(false);
  });

  it("rejects an empty patch", async () => {
    const actor = await createActor("renter");
    expect((await agent().patch("/api/auth/me").set(actor.auth).send({})).status).toBe(422);
  });
});

describe("change password", () => {
  it("changes the password and revokes every session", async () => {
    const actor = await createActor("renter");
    await agent().post("/api/auth/login").send({ email: actor.email, password: DEFAULT_PASSWORD });

    const res = await agent()
      .post("/api/auth/change-password")
      .set(actor.auth)
      .send({ currentPassword: DEFAULT_PASSWORD, newPassword: "BrandNew1!" });

    expect(res.status).toBe(204);
    expect(await db.refreshToken.count({ where: { userId: actor.id, revokedAt: null } })).toBe(0);

    const relogin = await agent()
      .post("/api/auth/login")
      .send({ email: actor.email, password: "BrandNew1!" });
    expect(relogin.status).toBe(200);
  });

  it("refuses when the current password is wrong", async () => {
    const actor = await createActor("renter");
    const res = await agent()
      .post("/api/auth/change-password")
      .set(actor.auth)
      .send({ currentPassword: "Wrong123!", newPassword: "BrandNew1!" });

    expect(res.status).toBe(401);
  });

  it("refuses to re-set the same password", async () => {
    const actor = await createActor("renter");
    const res = await agent()
      .post("/api/auth/change-password")
      .set(actor.auth)
      .send({ currentPassword: DEFAULT_PASSWORD, newPassword: DEFAULT_PASSWORD });

    expect(res.status).toBe(409);
  });
});

describe("GET /api/auth/sessions", () => {
  it("lists active sessions without exposing the token hash", async () => {
    const actor = await createActor("renter");
    await agent()
      .post("/api/auth/login")
      .set("User-Agent", "KhtaarCar/iOS")
      .send({ email: actor.email, password: DEFAULT_PASSWORD });

    const res = await agent().get("/api/auth/sessions").set(actor.auth);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].userAgent).toBe("KhtaarCar/iOS");
    expect(JSON.stringify(res.body)).not.toContain("tokenHash");
  });

  it("shows only the caller's own sessions", async () => {
    const mine = await createActor("renter");
    const theirs = await createActor("renter");
    await agent().post("/api/auth/login").send({ email: theirs.email, password: DEFAULT_PASSWORD });

    const res = await agent().get("/api/auth/sessions").set(mine.auth);
    expect(res.body).toHaveLength(0);
  });
});

describe("KYC documents", () => {
  it("accepts renter documents and puts the account into review", async () => {
    const actor = await createActor("renter");
    const res = await agent()
      .post("/api/auth/me/documents")
      .set(actor.auth)
      .send({
        cinFront: "https://cdn.khtaarcar.test/cin-front.jpg",
        licenseFront: "https://cdn.khtaarcar.test/licence.jpg",
      });

    expect(res.status).toBe(200);
    expect(res.body.documents.status).toBe("pending");
    expect(res.body.documents.cinFront).toBe("https://cdn.khtaarcar.test/cin-front.jpg");
  });

  it("clears a previous rejection reason on resubmission", async () => {
    const actor = await createActor("renter");
    await db.user.update({
      where: { id: actor.id },
      data: { docStatus: "rejected", docRejectionReason: "Photo illisible" },
    });

    const res = await agent()
      .post("/api/auth/me/documents")
      .set(actor.auth)
      .send({ cinFront: "https://cdn.khtaarcar.test/better.jpg" });

    expect(res.body.documents.status).toBe("pending");
    expect(res.body.documents.rejectionReason).toBeUndefined();
  });

  it("rejects insecure document URLs", async () => {
    const actor = await createActor("renter");
    const res = await agent()
      .post("/api/auth/me/documents")
      .set(actor.auth)
      .send({ cinFront: "http://cdn.khtaarcar.test/cin.jpg" });

    expect(res.status).toBe(422);
  });

  it("rejects an empty submission", async () => {
    const actor = await createActor("renter");
    expect((await agent().post("/api/auth/me/documents").set(actor.auth).send({})).status).toBe(422);
  });

  it("blocks a suspended user from submitting", async () => {
    const actor = await createActor("renter");
    await db.user.update({ where: { id: actor.id }, data: { status: "suspended" } });

    const res = await agent()
      .post("/api/auth/me/documents")
      .set(actor.auth)
      .send({ cinFront: "https://cdn.khtaarcar.test/cin.jpg" });

    expect(res.status).toBe(403);
  });

  it("lets an agency owner submit its company documents", async () => {
    const owner = await createActor("agency");
    const res = await agent()
      .post(`/api/auth/agencies/${owner.agencyId}/documents`)
      .set(owner.auth)
      .send({
        registreCommerce: "RC-123456",
        rcDocUrl: "https://cdn.khtaarcar.test/rc.pdf",
      });

    expect(res.status).toBe(200);
    expect(res.body.documents.status).toBe("pending");
    expect(res.body.documents.registreCommerce).toBe("RC-123456");
  });

  it("stops one agency from tampering with another's documents", async () => {
    const mine = await createActor("agency");
    const theirs = await createActor("agency");

    const res = await agent()
      .post(`/api/auth/agencies/${theirs.agencyId}/documents`)
      .set(mine.auth)
      .send({ taxId: "TAX-999" });

    expect(res.status).toBe(403);
    const untouched = await db.agency.findUnique({ where: { id: theirs.agencyId! } });
    expect(untouched?.taxId).toBeNull();
  });

  it("lets an admin submit on an agency's behalf", async () => {
    const admin = await createActor("admin");
    const agency = await createActor("agency");

    const res = await agent()
      .post(`/api/auth/agencies/${agency.agencyId}/documents`)
      .set(admin.auth)
      .send({ taxId: "TAX-100" });

    expect(res.status).toBe(200);
  });

  it("404s for an agency that does not exist", async () => {
    const admin = await createActor("admin");
    const res = await agent()
      .post("/api/auth/agencies/does-not-exist/documents")
      .set(admin.auth)
      .send({ taxId: "TAX-1" });

    expect(res.status).toBe(404);
  });
});
