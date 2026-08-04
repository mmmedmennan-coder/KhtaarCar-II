import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  createApiClient,
  createMemoryTokenStore,
  type TokenStore,
} from "../../../mobile/src/api/client";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function noContent(): Response {
  return new Response(null, { status: 204 });
}

describe("mobile ApiError", () => {
  it("marks network, timeout, throttle and server errors as retryable", () => {
    for (const status of [0, 408, 429, 500, 503]) {
      expect(new ApiError(status, "x").isRetryable, String(status)).toBe(true);
    }
  });

  it("marks client mistakes as not retryable", () => {
    for (const status of [400, 401, 403, 404, 409, 422]) {
      expect(new ApiError(status, "x").isRetryable, String(status)).toBe(false);
    }
  });
});

describe("createApiClient", () => {
  let tokens: TokenStore;

  beforeEach(() => {
    tokens = createMemoryTokenStore();
  });

  it("prefixes the base URL and strips a trailing slash", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(200, [{ id: "car-1" }]));
    const client = createApiClient({ baseUrl: "https://api.khtaarcar.ma/", tokens, fetchImpl });

    await client.get("/api/cars");

    expect(fetchImpl.mock.calls[0]![0]).toBe("https://api.khtaarcar.ma/api/cars");
  });

  it("attaches the bearer token when one is stored", async () => {
    await tokens.setAccessToken("token-abc");
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(200, {}));
    const client = createApiClient({ baseUrl: "https://api.test", tokens, fetchImpl });

    await client.get("/api/auth/me");

    const init = fetchImpl.mock.calls[0]![1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer token-abc");
  });

  it("omits the Authorization header when logged out", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(200, {}));
    const client = createApiClient({ baseUrl: "https://api.test", tokens, fetchImpl });

    await client.get("/api/cars");

    const init = fetchImpl.mock.calls[0]![1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it("serialises the body and sets the content type only when there is one", async () => {
    // A Response body can only be read once, so each call needs a fresh one.
    const fetchImpl = vi.fn().mockImplementation(async () => jsonResponse(201, { id: "1" }));
    const client = createApiClient({ baseUrl: "https://api.test", tokens, fetchImpl });

    await client.post("/api/cars", { make: "Dacia" });
    const withBody = fetchImpl.mock.calls[0]![1] as RequestInit;
    expect(withBody.body).toBe(JSON.stringify({ make: "Dacia" }));
    expect((withBody.headers as Record<string, string>)["Content-Type"]).toBe("application/json");

    await client.get("/api/cars");
    const withoutBody = fetchImpl.mock.calls[1]![1] as RequestInit;
    expect(withoutBody.body).toBeUndefined();
    expect((withoutBody.headers as Record<string, string>)["Content-Type"]).toBeUndefined();
  });

  it("returns undefined for 204 instead of trying to parse a body", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(noContent());
    const client = createApiClient({ baseUrl: "https://api.test", tokens, fetchImpl });

    await expect(client.delete("/api/cars/1")).resolves.toBeUndefined();
  });

  it("throws a typed ApiError carrying the server's message and details", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse(422, { message: "Certains champs sont invalides.", details: { email: ["invalide"] } })
    );
    const client = createApiClient({ baseUrl: "https://api.test", tokens, fetchImpl });

    const error = await client.post("/api/auth/register", {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(422);
    expect((error as ApiError).message).toBe("Certains champs sont invalides.");
    expect((error as ApiError).details).toEqual({ email: ["invalide"] });
  });

  it("converts a network failure into a retryable status-0 ApiError", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError("Network request failed"));
    const client = createApiClient({ baseUrl: "https://api.test", tokens, fetchImpl });

    const error = (await client.get("/api/cars").catch((e: unknown) => e)) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(0);
    expect(error.isRetryable).toBe(true);
  });

  it("refreshes once on 401 and replays the original request", async () => {
    await tokens.setAccessToken("expired");
    await tokens.setRefreshToken("refresh-1");

    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(401, { message: "expiré" }))
      .mockResolvedValueOnce(jsonResponse(200, { accessToken: "fresh", refreshToken: "refresh-2" }))
      .mockResolvedValueOnce(jsonResponse(200, { id: "user-1" }));

    const client = createApiClient({ baseUrl: "https://api.test", tokens, fetchImpl });
    await expect(client.get("/api/auth/me")).resolves.toEqual({ id: "user-1" });

    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(fetchImpl.mock.calls[1]![0]).toBe("https://api.test/api/auth/refresh");
    // The rotated refresh token must be persisted, or the next refresh fails.
    await expect(tokens.getAccessToken()).resolves.toBe("fresh");
    await expect(tokens.getRefreshToken()).resolves.toBe("refresh-2");
  });

  it("collapses concurrent 401s into a single refresh round-trip", async () => {
    await tokens.setAccessToken("expired");
    await tokens.setRefreshToken("refresh-1");

    const fetchImpl = vi.fn(async (url: string) => {
      if (url.endsWith("/api/auth/refresh")) {
        return jsonResponse(200, { accessToken: "fresh" });
      }
      // First call for each path 401s; the replay carries the fresh token.
      const token = await tokens.getAccessToken();
      return token === "fresh" ? jsonResponse(200, { ok: true }) : jsonResponse(401, { message: "expiré" });
    });

    const client = createApiClient({ baseUrl: "https://api.test", tokens, fetchImpl: fetchImpl as unknown as typeof fetch });
    await Promise.all([client.get("/api/bookings"), client.get("/api/notifications")]);

    const refreshCalls = fetchImpl.mock.calls.filter(([url]) => String(url).endsWith("/api/auth/refresh"));
    expect(refreshCalls).toHaveLength(1);
  });

  it("clears the session and notifies when refreshing fails", async () => {
    await tokens.setAccessToken("expired");
    await tokens.setRefreshToken("refresh-dead");
    const onSessionExpired = vi.fn();

    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(401, { message: "expiré" }))
      .mockResolvedValueOnce(jsonResponse(401, { message: "refus" }));

    const client = createApiClient({ baseUrl: "https://api.test", tokens, fetchImpl, onSessionExpired });

    await expect(client.get("/api/auth/me")).rejects.toBeInstanceOf(ApiError);
    expect(onSessionExpired).toHaveBeenCalledOnce();
    await expect(tokens.getAccessToken()).resolves.toBeNull();
    await expect(tokens.getRefreshToken()).resolves.toBeNull();
  });

  it("does not attempt a refresh when no refresh token is stored", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(401, { message: "non connecté" }));
    const client = createApiClient({ baseUrl: "https://api.test", tokens, fetchImpl });

    await expect(client.get("/api/auth/me")).rejects.toBeInstanceOf(ApiError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("skips the refresh cycle when asked to", async () => {
    await tokens.setRefreshToken("refresh-1");
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(401, { message: "expiré" }));
    const client = createApiClient({ baseUrl: "https://api.test", tokens, fetchImpl });

    await expect(client.request("/api/auth/me", { skipAuthRetry: true })).rejects.toBeInstanceOf(ApiError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
