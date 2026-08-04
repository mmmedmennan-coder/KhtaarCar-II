/**
 * Mobile HTTP client.
 *
 * Mirrors the web client's contract (same endpoints, same error shape) but
 * differs in one important way: React Native has no cookie jar we can rely
 * on across platforms, so the refresh token is held by an injectable
 * `TokenStore` (backed by encrypted storage in the app shell) instead of an
 * httpOnly cookie.
 *
 * Deliberately free of any `react-native` import so it is unit-testable in
 * plain Node.
 */

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = "ApiError";
  }

  /** True when retrying the exact same request could plausibly succeed. */
  get isRetryable(): boolean {
    return this.status === 0 || this.status === 408 || this.status === 429 || this.status >= 500;
  }
}

export interface TokenStore {
  getAccessToken(): Promise<string | null>;
  setAccessToken(token: string | null): Promise<void>;
  getRefreshToken(): Promise<string | null>;
  setRefreshToken(token: string | null): Promise<void>;
}

/** In-memory store — the default for tests and the fallback if secure storage fails. */
export function createMemoryTokenStore(): TokenStore {
  let access: string | null = null;
  let refresh: string | null = null;
  return {
    async getAccessToken() {
      return access;
    },
    async setAccessToken(token) {
      access = token;
    },
    async getRefreshToken() {
      return refresh;
    },
    async setRefreshToken(token) {
      refresh = token;
    },
  };
}

export interface ApiClientOptions {
  baseUrl: string;
  tokens: TokenStore;
  fetchImpl?: typeof fetch;
  /** Called when refreshing fails, so the shell can drop to the login screen. */
  onSessionExpired?: () => void;
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  /** Skips the 401 -> refresh -> retry cycle (used by refresh itself). */
  skipAuthRetry?: boolean;
  signal?: AbortSignal;
}

export interface ApiClient {
  request<T>(path: string, options?: RequestOptions): Promise<T>;
  get<T>(path: string, options?: Omit<RequestOptions, "method" | "body">): Promise<T>;
  post<T>(path: string, body?: unknown, options?: Omit<RequestOptions, "method" | "body">): Promise<T>;
  patch<T>(path: string, body?: unknown, options?: Omit<RequestOptions, "method" | "body">): Promise<T>;
  delete<T>(path: string, options?: Omit<RequestOptions, "method" | "body">): Promise<T>;
}

export function createApiClient({
  baseUrl,
  tokens,
  fetchImpl,
  onSessionExpired,
}: ApiClientOptions): ApiClient {
  const doFetch: typeof fetch = fetchImpl ?? globalThis.fetch;
  const base = baseUrl.replace(/\/$/, "");
  let refreshInFlight: Promise<string | null> | null = null;

  /** Collapses concurrent 401s into a single refresh round-trip. */
  async function refresh(): Promise<string | null> {
    refreshInFlight ??= (async () => {
      try {
        const refreshToken = await tokens.getRefreshToken();
        if (!refreshToken) return null;

        const res = await doFetch(`${base}/api/auth/refresh`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken }),
        });
        if (!res.ok) return null;

        const data = (await res.json()) as { accessToken?: string; refreshToken?: string };
        if (!data.accessToken) return null;

        await tokens.setAccessToken(data.accessToken);
        if (data.refreshToken) await tokens.setRefreshToken(data.refreshToken);
        return data.accessToken;
      } catch {
        return null;
      } finally {
        refreshInFlight = null;
      }
    })();
    return refreshInFlight;
  }

  async function send(path: string, options: RequestOptions): Promise<Response> {
    const accessToken = await tokens.getAccessToken();
    const headers: Record<string, string> = { Accept: "application/json" };
    if (options.body !== undefined) headers["Content-Type"] = "application/json";
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

    return doFetch(`${base}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
  }

  async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    let res: Response;
    try {
      res = await send(path, options);
    } catch (err) {
      // Network-level failure: surface it as a typed, retryable ApiError
      // rather than an opaque TypeError the screens can't reason about.
      throw new ApiError(0, "Connexion impossible. Vérifiez votre réseau.", err);
    }

    if (res.status === 401 && !options.skipAuthRetry) {
      const renewed = await refresh();
      if (renewed) {
        res = await send(path, options);
      } else {
        await tokens.setAccessToken(null);
        await tokens.setRefreshToken(null);
        onSessionExpired?.();
      }
    }

    if (res.status === 204) return undefined as T;

    const contentType = res.headers.get("content-type") ?? "";
    const payload = contentType.includes("application/json")
      ? ((await res.json()) as { message?: string; details?: unknown })
      : undefined;

    if (!res.ok) {
      throw new ApiError(res.status, payload?.message ?? "Une erreur est survenue.", payload?.details);
    }

    return payload as T;
  }

  return {
    request,
    get: (path, options) => request(path, { ...options, method: "GET" }),
    post: (path, body, options) => request(path, { ...options, method: "POST", body }),
    patch: (path, body, options) => request(path, { ...options, method: "PATCH", body }),
    delete: (path, options) => request(path, { ...options, method: "DELETE" }),
  };
}
