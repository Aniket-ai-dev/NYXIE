"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { recordAuditLog } from "@/lib/security/audit";
import { checkRateLimitAsync } from "@/lib/security/rate-limit";
import { PROVIDER_MODEL_CATALOG } from "@/modules/ai/catalog";
import {
  getAiPreferences,
  removeAiConnection,
  saveAiPreferences,
  saveEncryptedAiConnection,
} from "@/modules/ai/service";
import type { ActionState } from "@/services/auth/actions";
import { requireAuthenticatedUser } from "@/services/auth/session";

const saveConnectionSchema = z.object({
  provider: z.enum(["openai", "google", "anthropic"]),
  modelId: z.string().trim().min(2).max(80),
  label: z.string().trim().min(1).max(60).default("Personal Key"),
  apiKey: z.string().trim().min(10, "API key looks too short.").max(400),
});

const saveAiPreferencesSchema = z.object({
  preferred_provider: z.enum(["openai", "google", "anthropic"]),
  preferred_model_id: z.string().trim().min(2).max(80),
  ai_enabled: z.boolean(),
  allow_insights_on_dashboard: z.boolean(),
  auto_apply_mutations: z.boolean(),
  consent_scopes: z.object({
    finance: z.boolean(),
    nutrition: z.boolean(),
    wellness: z.boolean(),
    reflections: z.boolean(),
  }),
});

export async function saveAiConnectionAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireAuthenticatedUser();
  const rate = await checkRateLimitAsync(`ai:conn:${user.id}`, 15, 60_000);
  if (rate.unavailable) {
    return {
      status: "error",
      message: "Service temporarily unavailable. Please try again shortly.",
    };
  }
  if (!rate.allowed) {
    return {
      status: "error",
      message: "Too many key updates. Please wait a minute.",
    };
  }

  const rawProvider = String(formData.get("provider") ?? "google");
  const providerParse = z.enum(["openai", "google", "anthropic"]).safeParse(rawProvider);
  if (!providerParse.success) {
    return { status: "error", message: "Unsupported AI provider selected." };
  }
  const provider = providerParse.data;
  const customModelId = String(formData.get("customModelId") ?? "").trim();
  const selectedModelId = String(formData.get("modelId") ?? "").trim();
  const resolvedModelId =
    (selectedModelId === "__custom__" ? customModelId : selectedModelId) ||
    customModelId ||
    PROVIDER_MODEL_CATALOG[provider].defaultModel;

  const parsed = saveConnectionSchema.safeParse({
    provider,
    modelId: resolvedModelId,
    label: String(formData.get("label") ?? "Personal Key"),
    apiKey: String(formData.get("apiKey") ?? ""),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Invalid AI key details.",
    };
  }

  try {
    const safe = await saveEncryptedAiConnection(user.id, parsed.data);
    const prefs = await getAiPreferences(user.id);
    if (prefs.preferred_provider === provider) {
      await saveAiPreferences(user.id, {
        ai_enabled: prefs.ai_enabled,
        preferred_provider: provider,
        preferred_model_id: safe.model_id,
        allow_insights_on_dashboard: prefs.allow_insights_on_dashboard,
        auto_apply_mutations: prefs.auto_apply_mutations,
      });
    }
    revalidatePath("/settings/ai");
    return {
      status: "success",
      message: `Saved encrypted ${safe.provider.toUpperCase()} key (••••${safe.key_last4}) with model ${safe.model_id}.`,
    };
  } catch (err) {
    return {
      status: "error",
      message:
        err instanceof Error
          ? err.message
          : "Could not encrypt and store API key. Check ENCRYPTION_KEY.",
    };
  }
}

export async function saveAiPreferencesAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireAuthenticatedUser();
  const rate = await checkRateLimitAsync(`ai:prefs:${user.id}`, 20, 60_000);
  if (rate.unavailable) {
    return {
      status: "error",
      message: "Service temporarily unavailable. Please try again shortly.",
    };
  }
  if (!rate.allowed) {
    return {
      status: "error",
      message: "Too many preference updates. Please wait a minute.",
    };
  }

  const rawProvider = String(formData.get("preferred_provider") ?? "google");
  const providerParse = z
    .enum(["openai", "google", "anthropic"])
    .safeParse(rawProvider);
  if (!providerParse.success) {
    return { status: "error", message: "Unsupported AI provider selected." };
  }
  const provider = providerParse.data;
  const customPrefModel = String(
    formData.get("custom_preferred_model_id") ?? ""
  ).trim();
  const selectedPrefModel = String(
    formData.get("preferred_model_id") ?? ""
  ).trim();
  const modelId =
    (selectedPrefModel === "__custom__" ? customPrefModel : selectedPrefModel) ||
    customPrefModel ||
    PROVIDER_MODEL_CATALOG[provider].defaultModel;

  const parsed = saveAiPreferencesSchema.safeParse({
    preferred_provider: provider,
    preferred_model_id: modelId,
    ai_enabled: formData.get("ai_enabled") === "on",
    allow_insights_on_dashboard:
      formData.get("allow_insights_on_dashboard") === "on",
    auto_apply_mutations: formData.get("auto_apply_mutations") === "on",
    consent_scopes: {
      finance: formData.get("consent_finance") === "on",
      nutrition: formData.get("consent_nutrition") === "on",
      wellness: formData.get("consent_wellness") === "on",
      reflections: formData.get("consent_reflections") === "on",
    },
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Invalid AI preferences.",
    };
  }

  await saveAiPreferences(user.id, parsed.data);

  await recordAuditLog({
    userId: user.id,
    action: "ai.preferences_updated",
    entityType: "ai_preferences",
    entityId: user.id,
  });

  revalidatePath("/settings/ai");
  revalidatePath("/assistant");

  return {
    status: "success",
    message: `AI preferences saved (${provider.toUpperCase()} · ${modelId}).`,
  };
}

export async function deleteAiConnectionAction(
  formData: FormData
): Promise<void> {
  const user = await requireAuthenticatedUser();
  const rate = await checkRateLimitAsync(`ai:conn:del:${user.id}`, 20, 60_000);
  if (rate.unavailable || !rate.allowed) return;
  const id = String(formData.get("connectionId") ?? "").trim();
  if (!id) return;
  await removeAiConnection(user.id, id);
  revalidatePath("/settings/ai");
}
