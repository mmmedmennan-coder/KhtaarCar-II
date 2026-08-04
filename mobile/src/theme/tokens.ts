/**
 * Design tokens for the native app.
 *
 * Values mirror the web design system's CSS custom properties (see
 * `src/index.css`) so the two products look like the same brand. Kept as
 * plain data — no `react-native` import — so it can be unit-tested.
 */

export interface Palette {
  surface: string;
  surfaceSunken: string;
  surfaceRaised: string;
  border: string;
  text: string;
  textMuted: string;
  primary: string;
  primaryText: string;
  success: string;
  warning: string;
  danger: string;
  info: string;
}

export const lightPalette: Palette = {
  surface: "#ffffff",
  surfaceSunken: "#f6f7f9",
  surfaceRaised: "#ffffff",
  border: "#e3e6ea",
  text: "#111418",
  textMuted: "#5c6672",
  primary: "#c1272d", // Moroccan flag red
  primaryText: "#ffffff",
  success: "#0f7b46",
  warning: "#a86400",
  danger: "#b3261e",
  info: "#1d4ed8",
};

export const darkPalette: Palette = {
  surface: "#161a1f",
  surfaceSunken: "#0e1114",
  surfaceRaised: "#1e242b",
  border: "#2b323a",
  text: "#f2f4f6",
  textMuted: "#9aa5b1",
  primary: "#e14b51",
  primaryText: "#ffffff",
  success: "#4ade80",
  warning: "#fbbf24",
  danger: "#f87171",
  info: "#93b4fd",
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 6,
  md: 10,
  lg: 16,
  pill: 999,
} as const;

export const fontSize = {
  xs: 12,
  sm: 14,
  md: 16,
  lg: 20,
  xl: 26,
  xxl: 32,
} as const;

export type ThemeName = "light" | "dark";

export interface Theme {
  name: ThemeName;
  colors: Palette;
  spacing: typeof spacing;
  radius: typeof radius;
  fontSize: typeof fontSize;
}

export function buildTheme(name: ThemeName): Theme {
  return {
    name,
    colors: name === "dark" ? darkPalette : lightPalette,
    spacing,
    radius,
    fontSize,
  };
}
