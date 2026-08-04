/**
 * Persistence seam for the native app.
 *
 * The app shell injects a real implementation (Keychain / EncryptedSharedPreferences
 * via a native module). Everything else — including the token store — depends
 * only on this interface, which keeps auth logic testable in Node and lets the
 * storage backend be swapped without touching feature code.
 */
export interface SecureStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export function createMemoryStorage(seed: Record<string, string> = {}): SecureStorage {
  const map = new Map<string, string>(Object.entries(seed));
  return {
    async getItem(key) {
      return map.get(key) ?? null;
    },
    async setItem(key, value) {
      map.set(key, value);
    },
    async removeItem(key) {
      map.delete(key);
    },
  };
}

export const STORAGE_KEYS = {
  accessToken: "khtaarcar.accessToken",
  refreshToken: "khtaarcar.refreshToken",
  theme: "khtaarcar.theme",
} as const;

import type { TokenStore } from "../api/client";

/**
 * A TokenStore backed by secure storage.
 *
 * The access token is cached in memory after the first read so the hot path
 * (a header on every request) doesn't hit the native bridge each time, while
 * the refresh token is always read through — it changes rarely and losing a
 * rotation would silently log the user out.
 */
export function createPersistentTokenStore(storage: SecureStorage): TokenStore {
  let accessCache: string | null | undefined;

  return {
    async getAccessToken() {
      if (accessCache === undefined) {
        accessCache = await storage.getItem(STORAGE_KEYS.accessToken);
      }
      return accessCache;
    },
    async setAccessToken(token) {
      accessCache = token;
      if (token === null) await storage.removeItem(STORAGE_KEYS.accessToken);
      else await storage.setItem(STORAGE_KEYS.accessToken, token);
    },
    async getRefreshToken() {
      return storage.getItem(STORAGE_KEYS.refreshToken);
    },
    async setRefreshToken(token) {
      if (token === null) await storage.removeItem(STORAGE_KEYS.refreshToken);
      else await storage.setItem(STORAGE_KEYS.refreshToken, token);
    },
  };
}
