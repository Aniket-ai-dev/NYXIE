// @vitest-environment node
import crypto from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  ensureHarnessUserIdentity,
  loadHarnessState,
  resetHarnessState,
  saveHarnessState,
} from "@/services/database/harness";
import { exportUserSnapshot } from "@/services/database/identity";
import {
  createBudget,
  createTransaction,
  createWallet,
  listTransactions,
} from "@/modules/finance/service";
import { createFoodItem, createMeal } from "@/modules/nutrition/service";
import { listTasks } from "@/modules/routine/service";
import {
  buildWorkspaceContext,
  confirmOrDiscardAiAction,
  formatSafeProviderError,
  getAiPreferences,
  isTransientProviderError,
  listSafeAiConnections,
  saveAiPreferences,
  saveEncryptedAiConnection,
  verifyEncryptedConnectionDecryptionForTest,
} from "@/modules/ai/service";
import {
  LEGACY_MODEL_FALLBACKS,
  PROVIDER_MODEL_CATALOG,
} from "@/modules/ai/providers";
import { buildAiToolSet, executeValidatedAiTool } from "@/modules/ai/tools";
import type { AiMessageRow, PendingConfirmationAction } from "@/modules/ai/types";
import { mutateHarnessCollection } from "@/services/database/harness";

describe("AI BYOK encryption, tool authorization, and confirmation safety", () => {
  const userA = "aaaa9999-9999-4999-8999-999999999999";
  const userB = "bbbb0000-0000-4000-8000-000000000000";
  const encKey = crypto.randomBytes(32).toString("hex");

  beforeEach(() => {
    resetHarnessState();
    process.env.ENCRYPTION_KEY = encKey;
    const state = loadHarnessState();
    state.users.push({
      id: userA,
      email: "a@test.com",
      passwordHash: "h",
      passwordSalt: "s",
      emailVerified: true,
      createdAt: new Date().toISOString(),
    });
    ensureHarnessUserIdentity(state, userA, "User A");
    saveHarnessState(state);
  });

  it("encrypts BYOK keys without leaking plaintext or ciphertext in DTOs or data exports", async () => {
    const rawKey = "sk-live-very-secret-openai-token-9876";
    const safeDto = await saveEncryptedAiConnection(
      userA,
      {
        provider: "openai",
        modelId: "gpt-4o-mini",
        label: "Test Key",
        apiKey: rawKey,
      },
      encKey
    );

    expect(safeDto.key_last4).toBe("9876");
    expect(JSON.stringify(safeDto)).not.toContain(rawKey);
    expect(JSON.stringify(safeDto)).not.toContain("encrypted_key");

    const safeList = await listSafeAiConnections(userA);
    expect(safeList).toHaveLength(1);
    expect(JSON.stringify(safeList)).not.toContain(rawKey);

    const exported = await exportUserSnapshot(userA);
    const exportedJson = JSON.stringify(exported);
    expect(exportedJson).not.toContain(rawKey);
    expect(exportedJson).not.toContain("encrypted_key");
    expect(exportedJson).not.toContain("key_auth_tag");

    // Server-side decryption still recovers exact key
    expect(
      await verifyEncryptedConnectionDecryptionForTest(userA, "openai", encKey)
    ).toBe(rawKey);
  });

  it("rejects unknown tools, invalid arguments, and cross-user tool scoping", async () => {
    const pending: PendingConfirmationAction[] = [];

    await expect(
      executeValidatedAiTool(userA, "execute_raw_sql", { sql: "DROP TABLE" }, pending)
    ).rejects.toThrow("Unsupported AI tool");

    await expect(
      executeValidatedAiTool(
        userA,
        "create_transaction",
        { merchant_or_title: "", amount_minor: -10 },
        pending
      )
    ).rejects.toThrow();

    await expect(
      executeValidatedAiTool(
        userA,
        "get_tasks",
        { user_id: userB },
        pending
      )
    ).rejects.toThrow("Cross-user access denied");
  });

  it("never mutates database inside mutating tools until user explicitly confirms, and blocks User B confirmation", async () => {
    await createTransaction(userA, {
      type: "expense",
      status: "actual",
      amount_minor: 45000,
      currency: "INR",
      category_name: "Food",
      payment_method: "upi",
      merchant_or_title: "Existing Lunch",
      notes: "",
      source_module: "manual",
    });

    const pending: PendingConfirmationAction[] = [];
    const toolResult = (await executeValidatedAiTool(
      userA,
      "create_task",
      {
        title: "Pay Water Bill",
        priority: "high",
        timezone: "Asia/Kolkata",
      },
      pending
    )) as { requiresConfirmation: boolean; actionId: string };

    expect(toolResult.requiresConfirmation).toBe(true);
    expect(pending).toHaveLength(1);
    // CRITICAL: Database MUST STILL have 0 tasks before confirmation!
    expect(await listTasks(userA)).toHaveLength(0);

    // Persist assistant message containing the pending preview
    const msgId = crypto.randomUUID();
    mutateHarnessCollection<AiMessageRow>("ai_messages", userA, (rows) => {
      const msg: AiMessageRow = {
        id: msgId,
        user_id: userA,
        conversation_id: crypto.randomUUID(),
        role: "assistant",
        content: "Confirm task creation?",
        tool_calls: [{ toolName: "create_task", args: {} }],
        pending_confirmation: pending,
        created_at: new Date().toISOString(),
      };
      return { nextRows: [...rows, msg], result: msg };
    });

    // User B cannot confirm User A's pending action
    await expect(
      confirmOrDiscardAiAction(userB, {
        messageId: msgId,
        actionId: pending[0]!.actionId,
        decision: "confirm",
      })
    ).rejects.toThrow("Assistant message not found.");
    expect(await listTasks(userA)).toHaveLength(0);

    // User A confirms -> task is created once, and repeat confirmation is idempotent
    const confirmed = await confirmOrDiscardAiAction(userA, {
      messageId: msgId,
      actionId: pending[0]!.actionId,
      decision: "confirm",
    });
    expect(confirmed.action.status).toBe("confirmed");
    expect(await listTasks(userA)).toHaveLength(1);

    const replay = await confirmOrDiscardAiAction(userA, {
      messageId: msgId,
      actionId: pending[0]!.actionId,
      decision: "confirm",
    });
    expect(replay.createdId).toBe(confirmed.createdId);
    expect(await listTasks(userA)).toHaveLength(1);
    expect(await listTransactions(userA)).toHaveLength(1);
  });

  it("syncs preferred model changes to stored BYOK connections and exposes modern provider catalogs", async () => {
    expect(PROVIDER_MODEL_CATALOG.google.models).toContain("gemini-flash-latest");
    expect(PROVIDER_MODEL_CATALOG.openai.models).toContain("gpt-6-luna");
    expect(PROVIDER_MODEL_CATALOG.anthropic.models).toContain("claude-haiku-5-5");
    expect(LEGACY_MODEL_FALLBACKS["gemini-2.5-flash"]).toBe("gemini-flash-latest");

    await saveEncryptedAiConnection(
      userA,
      {
        provider: "google",
        modelId: "gemini-2.5-flash",
        label: "Gemini Key",
        apiKey: "AIzaSyDummyTestKey1234567890",
      },
      encKey
    );

    await saveAiPreferences(userA, {
      ai_enabled: true,
      preferred_provider: "google",
      preferred_model_id: "gemini-3.8-flash",
      allow_insights_on_dashboard: false,
      auto_apply_mutations: true,
    });

    const prefs = await getAiPreferences(userA);
    expect(prefs.preferred_model_id).toBe("gemini-3.8-flash");
    const conns = await listSafeAiConnections(userA);
    expect(conns[0]?.model_id).toBe("gemini-3.8-flash");
  });

  it("enforces default-OFF consent_scopes in prompt context, read tools, exposed toolset, and preserves scopes across preference saves", async () => {
    await createWallet(userA, {
      name: "Secret HDFC Salary",
      type: "bank",
      currency: "INR",
      opening_balance_minor: 5000000,
    });
    await createBudget(userA, {
      name: "Private Monthly Budget",
      period_type: "monthly",
      period_start: "2027-01-01",
      period_end: "2027-01-31",
      total_limit_minor: 1500000,
      currency: "INR",
      alert_threshold_pct: 80,
    });
    await createFoodItem(userA, {
      name: "Secret Protein Shake",
      serving_size: 1,
      serving_unit: "scoop",
      calories: 140,
      protein_g: 25,
      carbs_g: 4,
      fat_g: 2,
      is_estimated: false,
      source_note: "",
    });
    await createMeal(userA, {
      title: "Private Paneer Bowl",
      meal_slot: "lunch",
      planned_date_local: "2027-01-02",
      notes: "",
      ingredients_json: [],
    });

    // 1. Default OFF: sensitive finance and nutrition data omitted from LLM prompt context
    const closedCtx = await buildWorkspaceContext(userA);
    const closedSummary = JSON.parse(closedCtx.promptContextText) as {
      excludedScopes: string[];
      existing: Record<string, unknown>;
    };
    expect(closedSummary.excludedScopes).toEqual(
      expect.arrayContaining(["finance", "nutrition", "wellness", "reflections"])
    );
    expect(closedCtx.promptContextText).not.toContain("Secret HDFC Salary");
    expect(closedCtx.promptContextText).not.toContain("Private Monthly Budget");
    expect(closedCtx.promptContextText).not.toContain("Secret Protein Shake");
    expect(closedCtx.promptContextText).not.toContain("Private Paneer Bowl");
    expect(closedSummary.existing.wallets).toBeUndefined();
    expect(closedSummary.existing.budgets).toBeUndefined();
    expect(closedSummary.existing.meals).toBeUndefined();
    expect(closedSummary.existing.foods).toBeUndefined();

    // 2. Read tools fail closed & are omitted from exposed toolset when scopes are OFF
    const pending: PendingConfirmationAction[] = [];
    await expect(
      executeValidatedAiTool(userA, "get_budget_summary", {}, pending)
    ).rejects.toThrow(/Finance data sharing is disabled/i);
    await expect(
      executeValidatedAiTool(userA, "get_recent_transactions", {}, pending)
    ).rejects.toThrow(/Finance data sharing is disabled/i);
    await expect(
      executeValidatedAiTool(userA, "get_recurring_transactions", {}, pending)
    ).rejects.toThrow(/Finance data sharing is disabled/i);
    await expect(
      executeValidatedAiTool(userA, "get_nutrition_summary", {}, pending)
    ).rejects.toThrow(/Nutrition data sharing is disabled/i);

    const closedOverview = (await executeValidatedAiTool(
      userA,
      "get_workspace_overview",
      {},
      pending
    )) as { counts: Record<string, unknown>; excludedScopes: string[] };
    expect(closedOverview.counts.budgets).toBeUndefined();
    expect(closedOverview.counts.wallets).toBeUndefined();
    expect(closedOverview.counts.meals).toBeUndefined();
    expect(closedOverview.excludedScopes).toEqual(
      expect.arrayContaining(["finance", "nutrition"])
    );

    const closedTools = buildAiToolSet(userA, pending, []);
    expect("get_budget_summary" in closedTools).toBe(false);
    expect("get_recent_transactions" in closedTools).toBe(false);
    expect("get_recurring_transactions" in closedTools).toBe(false);
    expect("get_nutrition_summary" in closedTools).toBe(false);

    // 3. Explicit finance opt-in enables finance ONLY while nutrition remains blocked
    const financeOnly = {
      finance: true,
      nutrition: false,
      wellness: false,
      reflections: false,
    };
    const financeCtx = await buildWorkspaceContext(userA, financeOnly);
    expect(financeCtx.promptContextText).toContain("Secret HDFC Salary");
    expect(financeCtx.promptContextText).toContain("Private Monthly Budget");
    expect(financeCtx.promptContextText).not.toContain("Secret Protein Shake");
    expect(financeCtx.promptContextText).not.toContain("Private Paneer Bowl");

    const financeTools = buildAiToolSet(userA, pending, [], financeOnly);
    expect("get_budget_summary" in financeTools).toBe(true);
    expect("get_nutrition_summary" in financeTools).toBe(false);

    const budgetRes = (await executeValidatedAiTool(
      userA,
      "get_budget_summary",
      {},
      pending,
      financeOnly
    )) as { wallets: Array<{ name: string }> };
    expect(budgetRes.wallets[0]?.name).toBe("Secret HDFC Salary");
    await expect(
      executeValidatedAiTool(
        userA,
        "get_nutrition_summary",
        {},
        pending,
        financeOnly
      )
    ).rejects.toThrow(/Nutrition data sharing is disabled/i);

    // 4. Saving unrelated preference fields MUST preserve existing consent_scopes
    await saveAiPreferences(userA, {
      ai_enabled: true,
      preferred_provider: "google",
      preferred_model_id: "gemini-flash-latest",
      allow_insights_on_dashboard: false,
      consent_scopes: financeOnly,
    });
    await saveAiPreferences(userA, {
      ai_enabled: true,
      preferred_provider: "google",
      preferred_model_id: "gemini-3.8-flash",
      allow_insights_on_dashboard: true,
    });
    const preserved = await getAiPreferences(userA);
    expect(preserved.consent_scopes).toEqual(financeOnly);
  });

  it("classifies transient overload/timeout errors and returns readable messages without leaking raw provider crashes", () => {
    const highDemand = Object.assign(
      new Error("This model is currently experiencing high demand."),
      { statusCode: 503 }
    );
    expect(isTransientProviderError(highDemand)).toBe(true);
    expect(
      formatSafeProviderError(highDemand, "google", "gemini-3.8-flash")
    ).toMatch(/high demand/i);

    const timeoutErr = new DOMException("The operation was aborted due to timeout", "TimeoutError");
    expect(isTransientProviderError(timeoutErr)).toBe(true);
    expect(
      formatSafeProviderError(timeoutErr, "google", "gemini-3.8-flash")
    ).toMatch(/timed out/i);

    const authErr = Object.assign(new Error("Invalid API key"), { statusCode: 401 });
    expect(isTransientProviderError(authErr)).toBe(false);
  });
});
