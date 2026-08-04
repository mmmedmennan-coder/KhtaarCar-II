import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { AuthApi, Capabilities, CurrentUser, RegisterInput } from "../../api/auth";

const ANONYMOUS_CAPABILITIES: Capabilities = {
  canBrowse: true,
  canNegotiate: false,
  canBook: false,
  canListCars: false,
};

interface AuthContextValue {
  user: CurrentUser | null;
  isRestoring: boolean;
  isLoggedIn: boolean;
  capabilities: Capabilities;
  login: (email: string, password: string) => Promise<CurrentUser>;
  register: (input: RegisterInput) => Promise<CurrentUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<CurrentUser | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({
  children,
  authApi,
}: {
  children: React.ReactNode;
  authApi: AuthApi;
}) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [isRestoring, setIsRestoring] = useState(true);

  const refreshUser = useCallback(async (): Promise<CurrentUser | null> => {
    try {
      const fresh = await authApi.me();
      setUser(fresh);
      return fresh;
    } catch {
      setUser(null);
      return null;
    }
  }, [authApi]);

  // Cold start: try the keystore before showing anything, so a returning
  // user never sees the login screen flash before their session restores.
  useEffect(() => {
    let cancelled = false;
    authApi
      .restore()
      .then((restored) => {
        if (!cancelled) setUser(restored);
      })
      .finally(() => {
        if (!cancelled) setIsRestoring(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authApi]);

  const login = useCallback(
    async (emailValue: string, password: string) => {
      await authApi.login(emailValue, password);
      const current = await refreshUser();
      if (!current) throw new Error("Impossible de charger le profil après connexion.");
      return current;
    },
    [authApi, refreshUser]
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      await authApi.register(input);
      const current = await refreshUser();
      if (!current) throw new Error("Impossible de charger le profil après inscription.");
      return current;
    },
    [authApi, refreshUser]
  );

  const logout = useCallback(async () => {
    await authApi.logout();
    setUser(null);
  }, [authApi]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isRestoring,
      isLoggedIn: user !== null,
      capabilities: user?.capabilities ?? ANONYMOUS_CAPABILITIES,
      login,
      register,
      logout,
      refreshUser,
    }),
    [user, isRestoring, login, register, logout, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
