/**
 * Foundation-level integration coverage: the guarantees every other module
 * inherits from the app factory — health, security headers, CORS, body
 * limits, and a single consistent error envelope.
 */
import { describe, expect, it } from "vitest";
import { agent } from "../support/api";

describe("GET /api/health", () => {
  it("reports ok with a timestamp", async () => {
    const res = await agent().get("/api/health");

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(Number.isNaN(Date.parse(res.body.timestamp))).toBe(false);
  });
});

describe("security headers", () => {
  it("applies helmet's hardening defaults", async () => {
    const res = await agent().get("/api/health");

    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]?.toLowerCase()).toBe("sameorigin");
    expect(res.headers["strict-transport-security"]).toContain("max-age=");
  });

  it("does not advertise the server framework", async () => {
    const res = await agent().get("/api/health");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });
});

describe("CORS", () => {
  it("allows the configured origin with credentials", async () => {
    const res = await agent().get("/api/health").set("Origin", "http://localhost:5173");

    expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
    expect(res.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("does not echo an unknown origin back", async () => {
    const res = await agent().get("/api/health").set("Origin", "https://evil.example");
    expect(res.headers["access-control-allow-origin"]).not.toBe("https://evil.example");
  });
});

describe("error envelope", () => {
  it("returns 404 with a JSON message for an unknown API route", async () => {
    const res = await agent().get("/api/does-not-exist");

    expect(res.status).toBe(404);
    expect(res.body).toHaveProperty("message");
    expect(typeof res.body.message).toBe("string");
  });

  it("rejects malformed JSON with 400 rather than a stack trace", async () => {
    const res = await agent()
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .send('{"email": "broken"');

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty("message");
    expect(JSON.stringify(res.body)).not.toContain("at Object.");
  });

  it("never leaks a stack trace in the response body", async () => {
    const res = await agent().get("/api/cars/definitely-not-a-real-id");

    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.body).not.toHaveProperty("stack");
  });

  it("rejects a body over the 1 MB limit", async () => {
    const res = await agent()
      .post("/api/auth/login")
      .send({ email: "a@b.ma", password: "x".repeat(1_200_000) });

    expect(res.status).toBe(413);
  });
});
