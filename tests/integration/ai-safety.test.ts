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
import { createTransaction, listTransactions } from "@/modules/finance/service";
import { listTasks } from "@/modules/routine/service";
import {
  confirmOrDiscardAiAction,
  getAiPreferences,
  listSafeAiConnections,
  saveAiPreferences,
  saveEncryptedAiConnection,
  verifyEncryptedConnectionDecryptionForTest,
} from "@/modules/ai/service";
import {
  LEGACY_MODEL_FALLBACKS,
  PROVIDER_MODEL_CATALOG,
} from "@/modules/ai/providers";
import { executeValidatedAiTool } from "@/modules/ai/tools";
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
});
