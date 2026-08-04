import { describe, expect, it, vi } from "vitest";
import {
  createMemoryStorage,
  createPersistentTokenStore,
  STORAGE_KEYS,
  type SecureStorage,
} from "../../../mobile/src/lib/storage";

function spyStorage(seed: Record<string, string> = {}): SecureStorage & {
  getItem: ReturnType<typeof vi.fn>;
} {
  const inner = createMemoryStorage(seed);
  return {
    getItem: vi.fn(inner.getItem),
    setItem: inner.setItem,
    removeItem: inner.removeItem,
  } as SecureStorage & { getItem: ReturnType<typeof vi.fn> };
}

describe("createPersistentTokenStore", () => {
  it("reads tokens back from storage on a cold start", async () => {
    const storage = createMemoryStorage({
      [STORAGE_KEYS.accessToken]: "access-1",
      [STORAGE_KEYS.refreshToken]: "refresh-1",
    });
    const store = createPersistentTokenStore(storage);

    await expect(store.getAccessToken()).resolves.toBe("access-1");
    await expect(store.getRefreshToken()).resolves.toBe("refresh-1");
  });

  it("returns null when nothing has been stored", async () => {
    const store = createPersistentTokenStore(createMemoryStorage());
    await expect(store.getAccessToken()).resolves.toBeNull();
    await expect(store.getRefreshToken()).resolves.toBeNull();
  });

  it("persists what it is given", async () => {
    const storage = createMemoryStorage();
    const store = createPersistentTokenStore(storage);

    await store.setAccessToken("access-2");
    await store.setRefreshToken("refresh-2");

    await expect(storage.getItem(STORAGE_KEYS.accessToken)).resolves.toBe("access-2");
    await expect(storage.getItem(STORAGE_KEYS.refreshToken)).resolves.toBe("refresh-2");
  });

  it("removes the key on logout rather than storing the string 'null'", async () => {
    const storage = createMemoryStorage({
      [STORAGE_KEYS.accessToken]: "access-1",
      [STORAGE_KEYS.refreshToken]: "refresh-1",
    });
    const store = createPersistentTokenStore(storage);

    await store.setAccessToken(null);
    await store.setRefreshToken(null);

    await expect(storage.getItem(STORAGE_KEYS.accessToken)).resolves.toBeNull();
    await expect(storage.getItem(STORAGE_KEYS.refreshToken)).resolves.toBeNull();
  });

  it("caches the access token so the native bridge is hit once", async () => {
    const storage = spyStorage({ [STORAGE_KEYS.accessToken]: "access-1" });
    const store = createPersistentTokenStore(storage);

    await store.getAccessToken();
    await store.getAccessToken();
    await store.getAccessToken();

    expect(storage.getItem).toHaveBeenCalledTimes(1);
  });

  it("keeps the cache correct after a write", async () => {
    const storage = spyStorage({ [STORAGE_KEYS.accessToken]: "access-1" });
    const store = createPersistentTokenStore(storage);

    await store.getAccessToken();
    await store.setAccessToken("access-rotated");

    await expect(store.getAccessToken()).resolves.toBe("access-rotated");
    // Still only the initial read — the write updated the cache in place.
    expect(storage.getItem).toHaveBeenCalledTimes(1);
  });

  it("always reads the refresh token through, so rotations are never missed", async () => {
    const storage = spyStorage({ [STORAGE_KEYS.refreshToken]: "refresh-1" });
    const store = createPersistentTokenStore(storage);

    await store.getRefreshToken();
    await store.getRefreshToken();

    expect(storage.getItem).toHaveBeenCalledTimes(2);
  });
});
