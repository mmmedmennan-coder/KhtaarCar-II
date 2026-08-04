import { api, setAccessToken } from "./client";
import type { User } from "../../types";

interface AuthResponse {
  accessToken: string;
  user: User;
}

export const authApi = {
  async login(email: string, password: string): Promise<User> {
    const res = await api.post<AuthResponse>("/api/auth/login", { email, password });
    setAccessToken(res.accessToken);
    return res.user;
  },

  async register(input: { email: string; password: string; name: string; phone: string; role: "renter" | "agency" }): Promise<User> {
    const res = await api.post<AuthResponse>("/api/auth/register", input);
    setAccessToken(res.accessToken);
    return res.user;
  },

  async refresh(): Promise<User | null> {
    try {
      const res = await api.post<AuthResponse>("/api/auth/refresh", undefined, { skipAuthRetry: true });
      setAccessToken(res.accessToken);
      return res.user;
    } catch {
      return null;
    }
  },

  async logout(): Promise<void> {
    await api.post<void>("/api/auth/logout");
    setAccessToken(null);
  },

  me(): Promise<User> {
    return api.get<User>("/api/auth/me");
  },
};
