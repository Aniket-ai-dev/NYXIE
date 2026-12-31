import type { AiProviderName } from "./types";

/**
 * Pure client-safe model catalog shared between Server Actions and Client Components.
 * Kept separate from `providers.ts` so server-only AI SDKs and `node:crypto` never
 * enter browser JS bundles (prevents Turbopack `crypto-browserify`/`vm-browserify`
 * polyfills and shrinks `/settings/ai` client JS by ~422 KB).
 */
export const PROVIDER_MODEL_CATALOG: Record<
  AiProviderName,
  { label: string; models: string[]; defaultModel: string }
> = {
  google: {
    label: "Google Gemini",
    models: [
      "gemini-flash-latest",
      "gemini-3.8-flash",
      "gemini-3.6-flash",
      "gemini-3.5-flash",
      "gemini-3-flash-preview",
      "gemini-helium",
      "gemini-4-hydrogen",
      "gemini-4-neon",
      "gemini-4-carbon",
      "gemini-3.1-pro-preview",
      "gemini-2.5-flash",
      "gemini-2.5-pro",
    ],
    defaultModel: "gemini-flash-latest",
  },
  openai: {
    label: "OpenAI",
    models: [
      "gpt-6-luna",
      "gpt-6.2-sol",
      "gpt-6.3-astra",
      "gpt-6.1-terra",
      "gpt-5.4-mini",
      "gpt-5.4",
      "gpt-4.1-mini",
      "gpt-4o-mini",
    ],
    defaultModel: "gpt-6-luna",
  },
  anthropic: {
    label: "Anthropic Claude",
    models: [
      "claude-haiku-5-5",
      "claude-sonnet-5-6",
      "claude-opus-5-6",
      "claude-haiku-4-5",
      "claude-sonnet-4-6",
    ],
    defaultModel: "claude-haiku-5-5",
  },
};
