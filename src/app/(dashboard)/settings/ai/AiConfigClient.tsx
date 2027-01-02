"use client";

import { useActionState, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Badge,
  Button,
  EditorialCard,
  Input,
  Label,
  Select,
  StatusBanner,
} from "@/components/ui/primitives";
import { formatUtcInUserTz } from "@/lib/date";
import { PROVIDER_MODEL_CATALOG } from "@/modules/ai/catalog";
import type {
  AiPreferencesRow,
  AiProviderName,
  AiUsageLogRow,
  SafeAiConnectionDTO,
} from "@/modules/ai/types";
import type { ActionState } from "@/services/auth/actions";
import {
  deleteAiConnectionAction,
  saveAiConnectionAction,
  saveAiPreferencesAction,
} from "./actions";

const initialState: ActionState = { status: "idle" };

export function AiConfigClient({
  timezone,
  preferences,
  connections,
  usageLogs,
}: {
  timezone: string;
  preferences: AiPreferencesRow;
  connections: SafeAiConnectionDTO[];
  usageLogs: AiUsageLogRow[];
}) {
  const router = useRouter();
  const [keyState, keyAction, savingKey] = useActionState(
    saveAiConnectionAction,
    initialState
  );
  const [prefState, prefAction, savingPref] = useActionState(
    saveAiPreferencesAction,
    initialState
  );

  const [prefProvider, setPrefProvider] = useState<AiProviderName>(
    preferences.preferred_provider
  );
  const [prefModel, setPrefModel] = useState<string>(() => {
    const initialList = PROVIDER_MODEL_CATALOG[preferences.preferred_provider].models;
    return initialList.includes(preferences.preferred_model_id)
      ? preferences.preferred_model_id
      : "__custom__";
  });
  const [customPrefModel, setCustomPrefModel] = useState<string>(
    preferences.preferred_model_id
  );

  const [selectedProvider, setSelectedProvider] = useState<AiProviderName>(
    preferences.preferred_provider
  );
  const [selectedKeyModel, setSelectedKeyModel] = useState<string>(
    PROVIDER_MODEL_CATALOG[preferences.preferred_provider].defaultModel
  );
  const [customKeyModel, setCustomKeyModel] = useState<string>("");

  const [liveModelsByProvider, setLiveModelsByProvider] = useState<
    Partial<Record<AiProviderName, string[]>>
  >({});
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
    suggestedModel?: string;
  } | null>(null);

  const prefModelOptions = useMemo(() => {
    const base = PROVIDER_MODEL_CATALOG[prefProvider].models;
    const live = liveModelsByProvider[prefProvider] ?? [];
    return Array.from(new Set([...live, ...base]));
  }, [prefProvider, liveModelsByProvider]);

  const keyModelOptions = useMemo(() => {
    const base = PROVIDER_MODEL_CATALOG[selectedProvider].models;
    const live = liveModelsByProvider[selectedProvider] ?? [];
    return Array.from(new Set([...live, ...base]));
  }, [selectedProvider, liveModelsByProvider]);

  function handlePrefProviderChange(next: AiProviderName) {
    setPrefProvider(next);
    const nextDefault =
      (liveModelsByProvider[next] ?? PROVIDER_MODEL_CATALOG[next].models)[0] ??
      PROVIDER_MODEL_CATALOG[next].defaultModel;
    setPrefModel(nextDefault);
    setCustomPrefModel(nextDefault);
  }

  function handleKeyProviderChange(next: AiProviderName) {
    setSelectedProvider(next);
    const nextDefault =
      (liveModelsByProvider[next] ?? PROVIDER_MODEL_CATALOG[next].models)[0] ??
      PROVIDER_MODEL_CATALOG[next].defaultModel;
    setSelectedKeyModel(nextDefault);
    setCustomKeyModel("");
  }

  async function handleTestConnection(modelOverride?: string) {
    setTesting(true);
    setTestResult(null);
    const targetModel =
      modelOverride ??
      (prefModel === "__custom__" ? customPrefModel.trim() : prefModel);
    try {
      const res = await fetch("/api/ai/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: prefProvider,
          modelId: targetModel,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
        availableModels?: string[];
        suggestedModel?: string;
      };
      if (!res.ok) {
        setTestResult({
          ok: false,
          message: json.error ?? "Connection test failed.",
        });
        return;
      }
      if (json.availableModels?.length) {
        setLiveModelsByProvider((prev) => ({
          ...prev,
          [prefProvider]: json.availableModels,
        }));
      }
      setTestResult({
        ok: Boolean(json.ok),
        message: json.message ?? "Checked connection.",
        suggestedModel: json.suggestedModel,
      });
      router.refresh();
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : "Test request failed.",
      });
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="space-y-6">
      <EditorialCard>
        <h2 className="text-lg font-semibold">AI Activation &amp; Preferences</h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Keep AI disabled anytime to run 100% manually (with the built-in
          local schedule parser). Your API keys are encrypted server-side with
          AES-256-GCM and never returned to the browser.
        </p>
        <form action={prefAction} className="mt-4 space-y-4">
          {prefState.status === "error" && prefState.message ? (
            <StatusBanner tone="error" message={prefState.message} />
          ) : null}
          {prefState.status === "success" && prefState.message ? (
            <StatusBanner tone="success" message={prefState.message} />
          ) : null}
          {testResult ? (
            <StatusBanner
              tone={testResult.ok ? "success" : "error"}
              message={testResult.message}
            />
          ) : null}

          <div className="flex flex-wrap gap-6">
            <label className="flex items-center gap-2.5 text-sm font-semibold cursor-pointer">
              <input
                type="checkbox"
                name="ai_enabled"
                defaultChecked={preferences.ai_enabled}
                className="h-4 w-4 accent-[#111111]"
              />
              <span>Enable Optional AI Assistant</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm font-semibold cursor-pointer">
              <input
                type="checkbox"
                name="allow_insights_on_dashboard"
                defaultChecked={preferences.allow_insights_on_dashboard}
                className="h-4 w-4 accent-[#111111]"
              />
              <span>Show AI Insight Card on Dashboard</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm font-semibold cursor-pointer">
              <input
                type="checkbox"
                name="auto_apply_mutations"
                defaultChecked={preferences.auto_apply_mutations === true}
                className="h-4 w-4 accent-[#111111]"
              />
              <span>
                Auto-apply low-risk changes (financial, destructive &amp;
                preference actions always require confirmation)
              </span>
            </label>
          </div>

          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-cream)]/60 p-4 space-y-2.5">
            <div>
              <h3 className="text-sm font-semibold">
                External AI Data Sharing Consent (Off by Default)
              </h3>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Controls which data NYXIE shares with third-party LLM providers
                (Google Gemini, OpenAI, Anthropic). Future-Self Letters and
                transaction notes are never sent.
              </p>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  name="consent_finance"
                  defaultChecked={preferences.consent_scopes?.finance === true}
                  className="h-4 w-4 accent-[#111111]"
                />
                <span>Finance (wallets, budgets, recurring bills, transactions)</span>
              </label>
              <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  name="consent_nutrition"
                  defaultChecked={preferences.consent_scopes?.nutrition === true}
                  className="h-4 w-4 accent-[#111111]"
                />
                <span>Nutrition (meals, foods, nutrition goals)</span>
              </label>
              <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  name="consent_wellness"
                  defaultChecked={preferences.consent_scopes?.wellness === true}
                  className="h-4 w-4 accent-[#111111]"
                />
                <span>Wellness (sleep, exercise, reading, mindfulness)</span>
              </label>
              <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  name="consent_reflections"
                  defaultChecked={preferences.consent_scopes?.reflections === true}
                  className="h-4 w-4 accent-[#111111]"
                />
                <span>Reflections (Future-Self Letters always excluded)</span>
              </label>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="preferred_provider">Preferred Provider</Label>
              <Select
                id="preferred_provider"
                name="preferred_provider"
                value={prefProvider}
                onChange={(e) =>
                  handlePrefProviderChange(e.target.value as AiProviderName)
                }
              >
                <option value="google">Google Gemini</option>
                <option value="openai">OpenAI</option>
                <option value="anthropic">Anthropic</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="preferred_model_id">Preferred Model</Label>
              <Select
                id="preferred_model_id"
                name="preferred_model_id"
                value={
                  prefModelOptions.includes(prefModel)
                    ? prefModel
                    : "__custom__"
                }
                onChange={(e) => {
                  const val = e.target.value;
                  setPrefModel(val);
                  if (val !== "__custom__") {
                    setCustomPrefModel(val);
                  }
                }}
              >
                {prefModelOptions.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
                <option value="__custom__">Custom Model ID...</option>
              </Select>
            </div>
          </div>

          {prefModel === "__custom__" || !prefModelOptions.includes(prefModel) ? (
            <div>
              <Label htmlFor="custom_preferred_model_id">
                Custom Model ID (exact provider API ID)
              </Label>
              <Input
                id="custom_preferred_model_id"
                name="custom_preferred_model_id"
                value={customPrefModel}
                onChange={(e) => setCustomPrefModel(e.target.value)}
                placeholder="e.g. gemini-flash-latest, gpt-6-luna, claude-haiku-5-5"
              />
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={testing}
                onClick={() => handleTestConnection()}
              >
                {testing
                  ? "Testing & Fetching Models..."
                  : "Test Saved Key & Load Live Models"}
              </Button>
              {testResult?.suggestedModel ? (
                <Button
                  type="button"
                  variant="lemon"
                  size="sm"
                  onClick={() => {
                    setPrefModel(testResult.suggestedModel!);
                    setCustomPrefModel(testResult.suggestedModel!);
                  }}
                >
                  Use {testResult.suggestedModel}
                </Button>
              ) : null}
            </div>
            <Button type="submit" disabled={savingPref}>
              {savingPref ? "Saving..." : "Save AI Preferences"}
            </Button>
          </div>
        </form>
      </EditorialCard>

      <EditorialCard>
        <h2 className="text-lg font-semibold">
          Add or Rotate BYOK API Key (AES-256-GCM Encrypted)
        </h2>
        <form action={keyAction} className="mt-4 space-y-4">
          {keyState.status === "error" && keyState.message ? (
            <StatusBanner tone="error" message={keyState.message} />
          ) : null}
          {keyState.status === "success" && keyState.message ? (
            <StatusBanner tone="success" message={keyState.message} />
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="provider">Provider</Label>
              <Select
                id="provider"
                name="provider"
                value={selectedProvider}
                onChange={(e) =>
                  handleKeyProviderChange(e.target.value as AiProviderName)
                }
              >
                <option value="google">Google Gemini</option>
                <option value="openai">OpenAI</option>
                <option value="anthropic">Anthropic</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="modelId">Model ID</Label>
              <Select
                id="modelId"
                name="modelId"
                value={
                  keyModelOptions.includes(selectedKeyModel)
                    ? selectedKeyModel
                    : "__custom__"
                }
                onChange={(e) => setSelectedKeyModel(e.target.value)}
              >
                {keyModelOptions.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
                <option value="__custom__">Custom Model ID...</option>
              </Select>
            </div>
            {selectedKeyModel === "__custom__" ? (
              <div className="sm:col-span-2">
                <Label htmlFor="customModelId">Custom Model ID</Label>
                <Input
                  id="customModelId"
                  name="customModelId"
                  value={customKeyModel}
                  onChange={(e) => setCustomKeyModel(e.target.value)}
                  placeholder="Enter exact model ID..."
                />
              </div>
            ) : null}
            <div>
              <Label htmlFor="label">Key Label</Label>
              <Input
                id="label"
                name="label"
                defaultValue="Personal Key"
                required
              />
            </div>
            <div>
              <Label htmlFor="apiKey">API Key (Encrypted at Rest)</Label>
              <Input
                id="apiKey"
                name="apiKey"
                type="password"
                placeholder="Paste provider API key..."
                autoComplete="off"
                required
              />
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={savingKey}>
              {savingKey ? "Encrypting & Saving..." : "Save Encrypted Key"}
            </Button>
          </div>
        </form>

        {connections.length ? (
          <div className="mt-6 border-t border-[var(--border-subtle)] pt-4 space-y-2.5">
            <h3 className="text-sm font-semibold">Stored Provider Keys</h3>
            {connections.map((conn) => (
              <div
                key={conn.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-cream)]/65 px-4 py-3 text-sm"
              >
                <div>
                  <span className="font-semibold uppercase">
                    {conn.provider}
                  </span>{" "}
                  · {conn.model_id} ·{" "}
                  <span className="font-mono text-xs">
                    ••••{conn.key_last4}
                  </span>
                  <p className="text-xs text-[var(--text-muted)]">
                    {conn.label}
                  </p>
                </div>
                <form action={deleteAiConnectionAction}>
                  <input type="hidden" name="connectionId" value={conn.id} />
                  <Button type="submit" variant="ghost" size="sm">
                    Remove Key
                  </Button>
                </form>
              </div>
            ))}
          </div>
        ) : null}
      </EditorialCard>

      <EditorialCard>
        <h2 className="text-lg font-semibold">AI Usage &amp; Tool Logs</h2>
        {usageLogs.length ? (
          <ul className="mt-4 divide-y divide-[var(--border-subtle)] text-sm">
            {usageLogs.map((log) => (
              <li
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <div>
                  <span className="font-medium uppercase">{log.provider}</span>{" "}
                  · {log.model_id}
                  {log.tool_names.length ? (
                    <span className="ml-2 text-xs text-[var(--text-muted)]">
                      Tools: {log.tool_names.join(", ")}
                    </span>
                  ) : null}
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <Badge tone={log.status === "success" ? "olive" : "danger"}>
                    {log.status}
                  </Badge>
                  <span className="text-[var(--text-muted)] tabular-nums">
                    {log.prompt_tokens + log.completion_tokens} tok ·{" "}
                    {formatUtcInUserTz(log.created_at, timezone)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-[var(--text-secondary)]">
            No AI invocations recorded.
          </p>
        )}
      </EditorialCard>
    </div>
  );
}
