import type { ApiClient, TokenStore } from "./client";
import type { User } from "../../../shared/types";

export type VerificationChannel = "email" | "sms";

export interface Capabilities {
  canBrowse: boolean;
  canNegotiate: boolean;
  canBook: boolean;
  canListCars: boolean;
  blockedReason?: string;
}

export interface CurrentUser extends User {
  capabilities: Capabilities;
}

export interface RegisterInput {
  email: string;
  password: string;
  name: string;
  phone: string;
  role: "renter" | "agency";
  agencyName?: string;
  agencyCity?: string;
}

interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: User;
}

/**
 * Identity calls for the native app.
 *
 * Unlike the web client, this one persists the refresh token itself (there
 * is no reliable cookie jar on mobile), so every call that mints a session
 * writes both tokens to the injected store before returning.
 */
export function createAuthApi(client: ApiClient, tokens: TokenStore) {
  async function persist(res: AuthResponse): Promise<User> {
    await tokens.setAccessToken(res.accessToken);
    await tokens.setRefreshToken(res.refreshToken);
    return res.user;
  }

  return {
    async login(email: string, password: string): Promise<User> {
      return persist(await client.post<AuthResponse>("/api/auth/login", { email, password }));
    },

    async register(input: RegisterInput): Promise<User> {
      return persist(await client.post<AuthResponse>("/api/auth/register", input));
    },

    /** Restores a session on cold start. Returns null when there is none. */
    async restore(): Promise<CurrentUser | null> {
      const refreshToken = await tokens.getRefreshToken();
      if (!refreshToken) return null;

      try {
        const res = await client.post<AuthResponse>(
          "/api/auth/refresh",
          { refreshToken },
          { skipAuthRetry: true }
        );
        await persist(res);
        return await client.get<CurrentUser>("/api/auth/me");
      } catch {
        await tokens.setAccessToken(null);
        await tokens.setRefreshToken(null);
        return null;
      }
    },

    async logout(): Promise<void> {
      const refreshToken = await tokens.getRefreshToken();
      try {
        await client.post<void>("/api/auth/logout", { refreshToken });
      } finally {
        // Clear locally even if the call failed: the user asked to be logged
        // out, and a stale token in the keystore is a liability.
        await tokens.setAccessToken(null);
        await tokens.setRefreshToken(null);
      }
    },

    me(): Promise<CurrentUser> {
      return client.get<CurrentUser>("/api/auth/me");
    },

    updateProfile(input: { name?: string; phone?: string }): Promise<User> {
      return client.patch<User>("/api/auth/me", input);
    },

    requestVerificationCode(
      channel: VerificationChannel
    ): Promise<{ sentTo: string; expiresAt: string }> {
      return client.post("/api/auth/verify/request", { channel });
    },

    confirmVerificationCode(channel: VerificationChannel, code: string): Promise<User> {
      return client.post<User>("/api/auth/verify/confirm", { channel, code });
    },

    submitRenterDocuments(input: {
      cinFront?: string;
      cinBack?: string;
      licenseFront?: string;
      licenseBack?: string;
    }): Promise<User> {
      return client.post<User>("/api/auth/me/documents", input);
    },

    submitAgencyDocuments(
      agencyId: string,
      input: {
        registreCommerce?: string;
        taxId?: string;
        rcDocUrl?: string;
        taxDocUrl?: string;
        insuranceDocUrl?: string;
      }
    ): Promise<unknown> {
      return client.post(`/api/auth/agencies/${agencyId}/documents`, input);
    },
  };
}

export type AuthApi = ReturnType<typeof createAuthApi>;
