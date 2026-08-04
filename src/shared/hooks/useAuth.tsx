import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { authApi, type Capabilities, type CurrentUser, type RegisterInput } from "../api/auth";
import type { User } from "../../types";

/** Capabilities assumed while the session is still being restored. */
const ANONYMOUS_CAPABILITIES: Capabilities = {
  canBrowse: true,
  canNegotiate: false,
  canBook: false,
  canListCars: false,
};

interface AuthContextValue {
  user: CurrentUser | null;
  isLoading: boolean;
  isLoggedIn: boolean;
  capabilities: Capabilities;
  login: (email: string, password: string) => Promise<CurrentUser>;
  register: (input: RegisterInput) => Promise<CurrentUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<CurrentUser | null>;
  /** Merges a partial user (e.g. the result of a KYC upload) into state. */
  patchUser: (patch: Partial<User>) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  /**
   * `/me` is fetched after every auth transition rather than trusting the
   * login response: only `/me` carries `capabilities`, and those depend on
   * admin-side state (document approval, suspension) that can change between
   * a user's sessions.
   */
  const loadCurrentUser = useCallback(async (): Promise<CurrentUser | null> => {
    try {
      const fresh = await authApi.me();
      setUser(fresh);
      return fresh;
    } catch {
      setUser(null);
      return null;
    }
  }, []);

  // On mount, try to silently restore a session from the httpOnly cookie.
  useEffect(() => {
    let cancelled = false;
    authApi
      .refresh()
      .then(async (restored) => {
        if (cancelled) return;
        if (restored) await loadCurrentUser();
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadCurrentUser]);

  const login = useCallback(
    async (email: string, password: string) => {
      await authApi.login(email, password);
      const current = await loadCurrentUser();
      if (!current) throw new Error("Impossible de charger le profil après connexion.");
      return current;
    },
    [loadCurrentUser]
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      await authApi.register(input);
      const current = await loadCurrentUser();
      if (!current) throw new Error("Impossible de charger le profil après inscription.");
      return current;
    },
    [loadCurrentUser]
  );

  const logout = useCallback(async () => {
    await authApi.logout();
    setUser(null);
  }, []);

  const patchUser = useCallback((patch: Partial<User>) => {
    setUser((prev) => (prev ? { ...prev, ...patch } : prev));
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      isLoggedIn: user !== null,
      capabilities: user?.capabilities ?? ANONYMOUS_CAPABILITIES,
      login,
      register,
      logout,
      refreshUser: loadCurrentUser,
      patchUser,
    }),
    [user, isLoading, login, register, logout, loadCurrentUser, patchUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
