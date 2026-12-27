"use server";

import { z } from "zod";
import { recordAuditLog } from "@/lib/security/audit";
import { PROVIDER_MODEL_CATALOG } from "@/modules/ai/providers";
import {
  getAiPreferences,
  removeAiConnection,
  saveAiPreferences,
  saveEncryptedAiConnection,
} from "@/modules/ai/service";
import type { AiProviderName } from "@/modules/ai/types";
import type { ActionState } from "@/services/auth/actions";
import { requireAuthenticatedUser } from "@/services/auth/session";

const saveConnectionSchema = z.object({
  provider: z.enum(["openai", "google", "anthropic"]),
  modelId: z.string().trim().min(2).max(80),
  label: z.string().trim().min(1).max(60).default("Personal Key"),
  apiKey: z.string().trim().min(10, "API key looks too short.").max(400),
});

export async function saveAiConnectionAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireAuthenticatedUser();
  const provider = String(formData.get("provider") ?? "google") as AiProviderName;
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
  const provider = String(
    formData.get("preferred_provider") ?? "google"
  ) as AiProviderName;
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

  await saveAiPreferences(user.id, {
    ai_enabled: formData.get("ai_enabled") === "on",
    preferred_provider: provider,
    preferred_model_id: modelId,
    allow_insights_on_dashboard:
      formData.get("allow_insights_on_dashboard") === "on",
    auto_apply_mutations: formData.get("auto_apply_mutations") === "on",
  });

  await recordAuditLog({
    userId: user.id,
    action: "ai.preferences_updated",
    entityType: "ai_preferences",
    entityId: user.id,
  });

  return {
    status: "success",
    message: `AI preferences saved (${provider.toUpperCase()} · ${modelId}).`,
  };
}

export async function deleteAiConnectionAction(
  formData: FormData
): Promise<void> {
  const user = await requireAuthenticatedUser();
  const id = String(formData.get("connectionId") ?? "").trim();
  if (!id) return;
  await removeAiConnection(user.id, id);
}
