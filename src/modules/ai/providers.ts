import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";
import { decryptSecret } from "@/lib/crypto/encryption";
import type { AiConnectionRow, AiProviderName, SafeAiConnectionDTO } from "./types";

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

export const LEGACY_MODEL_FALLBACKS: Record<string, string> = {
  "gemini-2.5-flash": "gemini-flash-latest",
  "gemini-2.0-flash": "gemini-flash-latest",
  "gemini-2.5-pro": "gemini-3.1-pro-preview",
  "gpt-4o-mini": "gpt-6-luna",
  "gpt-4.1-mini": "gpt-6-luna",
  "gpt-5-mini": "gpt-6-luna",
  "gpt-4o": "gpt-6.2-sol",
  "gpt-5": "gpt-6.2-sol",
  "claude-3-5-haiku-latest": "claude-haiku-5-5",
  "claude-3-5-sonnet-latest": "claude-sonnet-5-6",
};

export function toSafeConnectionDTO(
  row: AiConnectionRow
): SafeAiConnectionDTO {
  return {
    id: row.id,
    provider: row.provider,
    model_id: row.model_id,
    label: row.label,
    key_last4: row.key_last4,
    is_active: row.is_active,
    last_validated_at: row.last_validated_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function createLanguageModelFromApiKey(
  provider: AiProviderName,
  modelId: string,
  apiKey: string
): LanguageModel {
  switch (provider) {
    case "openai": {
      const openai = createOpenAI({ apiKey });
      return openai(modelId);
    }
    case "google": {
      const google = createGoogleGenerativeAI({ apiKey });
      return google(modelId);
    }
    case "anthropic": {
      const anthropic = createAnthropic({ apiKey });
      return anthropic(modelId);
    }
  }
}

export function decryptConnectionApiKey(
  connection: AiConnectionRow,
  overrideEncryptionKey?: string
): string {
  return decryptSecret(
    {
      encryptedKey: connection.encrypted_key,
      keyIv: connection.key_iv,
      keyAuthTag: connection.key_auth_tag,
    },
    overrideEncryptionKey
  );
}

export function buildProviderLanguageModel(
  connection: AiConnectionRow,
  overrideEncryptionKey?: string,
  overrideModelId?: string
): LanguageModel {
  const apiKey = decryptConnectionApiKey(connection, overrideEncryptionKey);
  const modelId = overrideModelId?.trim() || connection.model_id;

  return createLanguageModelFromApiKey(connection.provider, modelId, apiKey);
}

/**
 * Queries the provider's live `/models` endpoint (using a server-side decrypted API key)
 * to discover currently active model IDs available to that key.
 */
export async function fetchAvailableModelsForApiKey(
  provider: AiProviderName,
  apiKey: string
): Promise<string[]> {
  try {
    if (provider === "google") {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}&pageSize=100`,
        { signal: AbortSignal.timeout(8000) }
      );
      if (!res.ok) return [];
      const json = (await res.json()) as {
        models?: Array<{
          name?: string;
          supportedGenerationMethods?: string[];
        }>;
      };
      return (json.models ?? [])
        .filter((m) =>
          (m.supportedGenerationMethods ?? []).includes("generateContent")
        )
        .map((m) => (m.name ?? "").replace(/^models\//, ""))
        .filter((id) => id.includes("gemini"))
        .slice(0, 30);
    }

    if (provider === "openai") {
      const res = await fetch("https://api.openai.com/v1/models", {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return [];
      const json = (await res.json()) as {
        data?: Array<{ id?: string }>;
      };
      return (json.data ?? [])
        .map((m) => m.id ?? "")
        .filter(
          (id) =>
            (id.startsWith("gpt-") || id.startsWith("o")) &&
            !id.includes("audio") &&
            !id.includes("realtime") &&
            !id.includes("tts") &&
            !id.includes("transcribe") &&
            !id.includes("image")
        )
        .sort()
        .reverse()
        .slice(0, 30);
    }

    if (provider === "anthropic") {
      const res = await fetch("https://api.anthropic.com/v1/models", {
        headers: {
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return [];
      const json = (await res.json()) as {
        data?: Array<{ id?: string }>;
      };
      return (json.data ?? [])
        .map((m) => m.id ?? "")
        .filter((id) => id.startsWith("claude-"))
        .slice(0, 30);
    }
  } catch {
    return [];
  }
  return [];
}

/**
 * Checks optional server environment keys (only when explicitly configured in deployment).
 * Order of preference starts with `preferredProvider`, then falls back across other configured providers.
 */
export function resolveServerEnvLanguageModel(
  preferredProvider?: AiProviderName,
  preferredModelId?: string
): {
  model: LanguageModel;
  provider: AiProviderName;
  modelId: string;
} | null {
  const candidates: AiProviderName[] = preferredProvider
    ? [
        preferredProvider,
        ...(["google", "openai", "anthropic"] as AiProviderName[]).filter(
          (p) => p !== preferredProvider
        ),
      ]
    : ["google", "openai", "anthropic"];

  for (const provider of candidates) {
    const apiKey =
      provider === "google"
        ? (process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ||
            process.env.GEMINI_API_KEY?.trim() ||
            "")
        : provider === "openai"
          ? process.env.OPENAI_API_KEY?.trim() || ""
          : process.env.ANTHROPIC_API_KEY?.trim() || "";

    if (!apiKey) continue;

    const modelId =
      provider === preferredProvider && preferredModelId
        ? preferredModelId
        : PROVIDER_MODEL_CATALOG[provider].defaultModel;

    return {
      model: createLanguageModelFromApiKey(provider, modelId, apiKey),
      provider,
      modelId,
    };
  }

  return null;
}
