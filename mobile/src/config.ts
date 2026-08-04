/**
 * Build-time configuration for the native app.
 *
 * `API_BASE_URL` is injected by the release pipeline (Gradle `buildConfigField` /
 * Xcode build setting surfaced through a generated module). The default targets
 * the local dev server on the Android emulator loopback alias.
 */
declare const __DEV__: boolean;

const DEV_API_BASE_URL = "http://10.0.2.2:3000";
const PROD_API_BASE_URL = "https://api.khtaarcar.ma";

export const config = {
  apiBaseUrl:
    (globalThis as { KHTAARCAR_API_BASE_URL?: string }).KHTAARCAR_API_BASE_URL ??
    (typeof __DEV__ !== "undefined" && __DEV__ ? DEV_API_BASE_URL : PROD_API_BASE_URL),
  appName: "KhtaarCar",
  /** Requests slower than this are aborted so a screen never hangs forever. */
  requestTimeoutMs: 20_000,
} as const;
