import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useColorScheme } from "react-native";
import { buildTheme, type Theme, type ThemeName } from "./tokens";
import { STORAGE_KEYS, type SecureStorage } from "../lib/storage";

interface ThemeContextValue {
  theme: Theme;
  /** `null` means "follow the OS". */
  preference: ThemeName | null;
  setPreference: (next: ThemeName | null) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({
  children,
  storage,
}: {
  children: React.ReactNode;
  storage: SecureStorage;
}) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemeName | null>(null);

  useEffect(() => {
    let cancelled = false;
    storage.getItem(STORAGE_KEYS.theme).then((stored) => {
      if (!cancelled && (stored === "light" || stored === "dark")) {
        setPreferenceState(stored);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [storage]);

  function setPreference(next: ThemeName | null) {
    setPreferenceState(next);
    if (next === null) void storage.removeItem(STORAGE_KEYS.theme);
    else void storage.setItem(STORAGE_KEYS.theme, next);
  }

  const theme = useMemo(
    () => buildTheme(preference ?? (systemScheme === "dark" ? "dark" : "light")),
    [preference, systemScheme]
  );

  const value = useMemo(() => ({ theme, preference, setPreference }), [theme, preference]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within a ThemeProvider");
  return ctx.theme;
}

export function useThemePreference(): Pick<ThemeContextValue, "preference" | "setPreference"> {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useThemePreference must be used within a ThemeProvider");
  return { preference: ctx.preference, setPreference: ctx.setPreference };
}
