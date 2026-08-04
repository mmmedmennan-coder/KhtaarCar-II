import { GoogleGenAI } from "@google/genai";
import { env } from "./env";

let client: GoogleGenAI | null | undefined;

/** Returns null (rather than throwing) when no key is configured, so AI
 *  features degrade gracefully to their deterministic fallback instead of
 *  crashing the request. */
export function getGeminiClient(): GoogleGenAI | null {
  if (client !== undefined) return client;
  client = env.GEMINI_API_KEY ? new GoogleGenAI({ apiKey: env.GEMINI_API_KEY }) : null;
  return client;
}
