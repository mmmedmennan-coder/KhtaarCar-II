/**
 * Re-export of the shared domain contract.
 *
 * The single source of truth lives in `shared/types.ts` so the web app,
 * the React Native app, and the server DTO mappers can never drift apart.
 * This file exists only so existing `../types` imports keep working.
 */
export * from "../shared/types";
