import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApiClient, createMemoryTokenStore, type TokenStore } from "../../../mobile/src/api/client";
import { createAuthApi, type AuthApi } from "../../../mobile/src/api/auth";

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const SESSION = {
  accessToken: "access-1",
  refreshToken: "refresh-1",
  user: { id: "u1", email: "a@b.ma", name: "Yasmine" },
};

describe("mobile auth API", () => {
  let tokens: TokenStore;
  let fetchImpl: ReturnType<typeof vi.fn>;
  let authApi: AuthApi;

  beforeEach(() => {
    tokens = createMemoryTokenStore();
    fetchImpl = vi.fn();
    const client = createApiClient({
      baseUrl: "https://api.test",
      tokens,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    authApi = createAuthApi(client, tokens);
  });

  it("persists both tokens on login", async () => {
    fetchImpl.mockResolvedValueOnce(json(200, SESSION));

    const user = await authApi.login("a@b.ma", "Passw0rd!");

    expect(user.id).toBe("u1");
    await expect(tokens.getAccessToken()).resolves.toBe("access-1");
    await expect(tokens.getRefreshToken()).resolves.toBe("refresh-1");
  });

  it("persists both tokens on register", async () => {
    fetchImpl.mockResolvedValueOnce(json(201, SESSION));

    await authApi.register({
      email: "a@b.ma",
      password: "Passw0rd!",
      name: "Yasmine",
      phone: "+212612345678",
      role: "renter",
    });

    await expect(tokens.getRefreshToken()).resolves.toBe("refresh-1");
  });

  it("does not persist anything when login fails", async () => {
    fetchImpl.mockResolvedValueOnce(json(401, { message: "E-mail ou mot de passe incorrect." }));

    await expect(authApi.login("a@b.ma", "wrong")).rejects.toThrow(/incorrect/);
    await expect(tokens.getAccessToken()).resolves.toBeNull();
    await expect(tokens.getRefreshToken()).resolves.toBeNull();
  });

  it("restore returns null without a stored refresh token, making no request", async () => {
    await expect(authApi.restore()).resolves.toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("restore refreshes then loads the profile", async () => {
    await tokens.setRefreshToken("refresh-1");
    fetchImpl
      .mockResolvedValueOnce(json(200, { ...SESSION, accessToken: "access-2", refreshToken: "refresh-2" }))
      .mockResolvedValueOnce(json(200, { ...SESSION.user, capabilities: { canBook: true } }));

    const user = await authApi.restore();

    expect(user).toMatchObject({ id: "u1", capabilities: { canBook: true } });
    await expect(tokens.getAccessToken()).resolves.toBe("access-2");
    await expect(tokens.getRefreshToken()).resolves.toBe("refresh-2");
  });

  it("restore clears a dead session rather than leaving a stale token behind", async () => {
    await tokens.setAccessToken("stale");
    await tokens.setRefreshToken("revoked");
    fetchImpl.mockResolvedValueOnce(json(401, { message: "Session révoquée." }));

    await expect(authApi.restore()).resolves.toBeNull();
    await expect(tokens.getAccessToken()).resolves.toBeNull();
    await expect(tokens.getRefreshToken()).resolves.toBeNull();
  });

  it("logout sends the refresh token so the server can revoke that session", async () => {
    await tokens.setRefreshToken("refresh-1");
    fetchImpl.mockResolvedValueOnce(new Response(null, { status: 204 }));

    await authApi.logout();

    const body = JSON.parse((fetchImpl.mock.calls[0]![1] as RequestInit).body as string);
    expect(body.refreshToken).toBe("refresh-1");
  });

  it("logout clears local tokens even when the network call fails", async () => {
    await tokens.setAccessToken("access-1");
    await tokens.setRefreshToken("refresh-1");
    fetchImpl.mockRejectedValueOnce(new TypeError("offline"));

    await expect(authApi.logout()).rejects.toBeTruthy();
    await expect(tokens.getAccessToken()).resolves.toBeNull();
    await expect(tokens.getRefreshToken()).resolves.toBeNull();
  });

  it("posts the chosen channel when requesting a code", async () => {
    fetchImpl.mockResolvedValueOnce(json(200, { sentTo: "y••••@b.ma", expiresAt: "2026-08-04T00:10:00Z" }));

    await authApi.requestVerificationCode("sms");

    expect(fetchImpl.mock.calls[0]![0]).toBe("https://api.test/api/auth/verify/request");
    expect(JSON.parse((fetchImpl.mock.calls[0]![1] as RequestInit).body as string)).toEqual({
      channel: "sms",
    });
  });

  it("targets the agency-scoped document endpoint", async () => {
    fetchImpl.mockResolvedValueOnce(json(200, {}));

    await authApi.submitAgencyDocuments("agency-7", { taxId: "TAX-1" });

    expect(fetchImpl.mock.calls[0]![0]).toBe(
      "https://api.test/api/auth/agencies/agency-7/documents"
    );
  });
});
