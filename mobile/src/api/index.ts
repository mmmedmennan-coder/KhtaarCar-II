import React, { createContext, useContext } from "react";
import { createApiClient, type ApiClient, type TokenStore } from "./client";
import { config } from "../config";

const ApiContext = createContext<ApiClient | null>(null);

export function ApiProvider({
  children,
  client,
}: {
  children: React.ReactNode;
  client: ApiClient;
}) {
  return React.createElement(ApiContext.Provider, { value: client }, children);
}

export function useApi(): ApiClient {
  const ctx = useContext(ApiContext);
  if (!ctx) throw new Error("useApi must be used within an ApiProvider");
  return ctx;
}

/** Builds the app's real client. Tests construct their own with a stub fetch. */
export function createAppApiClient(tokens: TokenStore, onSessionExpired?: () => void): ApiClient {
  return createApiClient({ baseUrl: config.apiBaseUrl, tokens, onSessionExpired });
}

export { ApiError, createApiClient, createMemoryTokenStore } from "./client";
export type { ApiClient, TokenStore } from "./client";
