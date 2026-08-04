import { api, setAccessToken } from "./client";
import type { User } from "../../types";

/**
 * Identity API surface for the web client.
 *
 * The browser never handles the refresh token: it arrives as an httpOnly
 * cookie the server sets, so only `accessToken` is kept (in memory) here.
 */

export type VerificationChannel = "email" | "sms";

export interface Capabilities {
  canBrowse: boolean;
  canNegotiate: boolean;
  canBook: boolean;
  canListCars: boolean;
  blockedReason?: string;
}

/**
 * What `GET /api/auth/me` returns: the shared `User` contract plus the
 * server-derived capability set. Capabilities live only on this endpoint
 * because they depend on admin-side state, so they are always freshly read
 * rather than cached from a login response.
 */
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

export interface SessionSummary {
  id: string;
  userAgent: string | null;
  ip: string | null;
  createdAt: string;
  expiresAt: string;
}

interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: User;
}

export const authApi = {
  async login(email: string, password: string): Promise<User> {
    const res = await api.post<AuthResponse>("/api/auth/login", { email, password });
    setAccessToken(res.accessToken);
    return res.user;
  },

  async register(input: RegisterInput): Promise<User> {
    const res = await api.post<AuthResponse>("/api/auth/register", input);
    setAccessToken(res.accessToken);
    return res.user;
  },

  async refresh(): Promise<User | null> {
    try {
      const res = await api.post<AuthResponse>("/api/auth/refresh", undefined, {
        skipAuthRetry: true,
      });
      setAccessToken(res.accessToken);
      return res.user;
    } catch {
      // No session to restore — an anonymous visitor, not an error.
      return null;
    }
  },

  async logout(): Promise<void> {
    try {
      await api.post<void>("/api/auth/logout");
    } finally {
      // Drop the local token even if the network call failed, so the UI
      // never shows a logged-in state the server has already forgotten.
      setAccessToken(null);
    }
  },

  async logoutEverywhere(): Promise<number> {
    const res = await api.post<{ revoked: number }>("/api/auth/logout-all");
    setAccessToken(null);
    return res.revoked;
  },

  me(): Promise<CurrentUser> {
    return api.get<CurrentUser>("/api/auth/me");
  },

  updateProfile(input: { name?: string; phone?: string }): Promise<User> {
    return api.patch<User>("/api/auth/me", input);
  },

  changePassword(currentPassword: string, newPassword: string): Promise<void> {
    return api.post<void>("/api/auth/change-password", { currentPassword, newPassword });
  },

  listSessions(): Promise<SessionSummary[]> {
    return api.get<SessionSummary[]>("/api/auth/sessions");
  },

  requestVerificationCode(
    channel: VerificationChannel
  ): Promise<{ sentTo: string; expiresAt: string }> {
    return api.post("/api/auth/verify/request", { channel });
  },

  confirmVerificationCode(channel: VerificationChannel, code: string): Promise<User> {
    return api.post<User>("/api/auth/verify/confirm", { channel, code });
  },

  submitRenterDocuments(input: {
    cinFront?: string;
    cinBack?: string;
    licenseFront?: string;
    licenseBack?: string;
  }): Promise<User> {
    return api.post<User>("/api/auth/me/documents", input);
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
    return api.post(`/api/auth/agencies/${agencyId}/documents`, input);
  },
};
