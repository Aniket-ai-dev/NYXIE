// @vitest-environment node
import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ensureHarnessUserIdentity,
  loadHarnessState,
  resetHarnessState,
  saveHarnessState,
} from "@/services/database/harness";
import { getUserIdentityBundle } from "@/services/database/identity";
import {
  listBudgets,
  listRecurringTransactions,
  listTransactions,
  listWallets,
} from "@/modules/finance/service";
import { listGoalsWithMilestones } from "@/modules/goals/service";
import { listHabitsWithLogs } from "@/modules/habits/service";
import {
  getNutritionGoals,
  listFoodItems,
  listMealEntries,
  listMeals,
} from "@/modules/nutrition/service";
import { listProducts, listShoppingLists } from "@/modules/ration/service";
import {
  listReminders,
  listRoutines,
  listTasks,
} from "@/modules/routine/service";
import {
  confirmOrDiscardAiAction,
  runAssistantTurn,
  undoAiAction,
} from "@/modules/ai/service";
import { executeValidatedAiTool } from "@/modules/ai/tools";
import type { PendingConfirmationAction } from "@/modules/ai/types";

const mockGetAuth = vi.fn();
vi.mock("@/services/auth/session", () => ({
  getAuthenticatedUser: () => mockGetAuth(),
  LOCAL_SESSION_COOKIE: "lifeos_local_session",
}));

import { POST as postChat } from "@/app/api/ai/chat/route";
import { POST as postConfirm } from "@/app/api/ai/confirm-action/route";
import { POST as postUndo } from "@/app/api/ai/undo-action/route";

describe("AI paragraph schedule auto-apply, full-feature CRUD, and undo", () => {
  const userA = "aaaa1111-1111-4111-8111-111111111111";
  const userB = "bbbb2222-2222-4222-8222-222222222222";

  beforeEach(() => {
    resetHarnessState();
    mockGetAuth.mockReset();
    process.env.ENCRYPTION_KEY = crypto.randomBytes(32).toString("hex");
    const state = loadHarnessState();
    state.users.push(
      {
        id: userA,
        email: "a@test.com",
        passwordHash: "h",
        passwordSalt: "s",
        emailVerified: true,
        createdAt: new Date().toISOString(),
      },
      {
        id: userB,
        email: "b@test.com",
        passwordHash: "h",
        passwordSalt: "s",
        emailVerified: true,
        createdAt: new Date().toISOString(),
      }
    );
    ensureHarnessUserIdentity(state, userA, "User A");
    ensureHarnessUserIdentity(state, userB, "User B");
    saveHarnessState(state);
  });

  it("auto-applies a multi-feature paragraph across all modules, auto-enables Nutrition, and supports full Undo All", async () => {
    const paragraph = [
      "I wake up at 5:45 AM and sleep at 10:15 PM.",
      "Morning routine from 6:00 to 6:45 AM: meditation 15 mins, yoga 30 mins.",
      "Dentist checkup tomorrow at 4pm.",
      "Remind me to pay rent tomorrow at 9am.",
      "Habit: read 20 pages daily.",
      "Goal: save 50000 INR by 2027-03-31.",
      "Set monthly budget 20000 INR.",
      "Recurring bill: internet 999 monthly.",
      "Spent 250 on lunch today.",
      "Buy 5kg rice, 2 litre milk for weekly groceries.",
      "Breakfast: oats (320 kcal, 14g protein).",
      "Set daily calorie target 2100 kcal and 110g protein.",
    ].join(" ");

    const beforeBundle = await getUserIdentityBundle(userA);
    expect(beforeBundle?.preferences.enabled_modules.nutrition).toBe(false);
    expect(beforeBundle?.preferences.wake_time_local).toBe("06:30");

    const { assistantMessage } = await runAssistantTurn(userA, paragraph, {
      executionMode: "auto",
    });

    expect(assistantMessage.meta?.executionMode).toBe("auto");
    expect(assistantMessage.meta?.engine).toBe("local_parser");
    expect(assistantMessage.meta?.autoEnabledModules).toContain("nutrition");

    // FIX-004: Sensitive/financial/preference mutations MUST stay pending even in auto mode!
    const stillPending = assistantMessage.pending_confirmation.filter(
      (a) => a.status === "pending"
    );
    expect(stillPending.length).toBeGreaterThan(0);
    expect(
      stillPending.some((a) => a.toolName === "create_transaction")
    ).toBe(true);
    expect(
      stillPending.some((a) => a.toolName === "update_schedule_preferences")
    ).toBe(true);
    expect(await listTransactions(userA)).toHaveLength(0);

    // Explicitly confirm the queued high-risk/financial/preference mutations
    await confirmOrDiscardAiAction(userA, {
      messageId: assistantMessage.id,
      actionId: "all",
      decision: "confirm",
    });

    // Verify ALL features were populated after confirmation
    const afterBundle = await getUserIdentityBundle(userA);
    expect(afterBundle?.preferences.wake_time_local).toBe("05:45");
    expect(afterBundle?.preferences.sleep_time_local).toBe("22:15");
    expect(afterBundle?.preferences.enabled_modules.nutrition).toBe(true);

    const { routines, itemsByRoutine } = await listRoutines(userA);
    expect(routines).toHaveLength(1);
    expect(itemsByRoutine[routines[0]!.id]).toHaveLength(2);

    expect(await listTasks(userA)).toHaveLength(1);
    expect(await listReminders(userA)).toHaveLength(1);
    expect((await listHabitsWithLogs(userA)).habits).toHaveLength(1);
    expect((await listGoalsWithMilestones(userA)).goals).toHaveLength(1);
    expect((await listBudgets(userA)).budgets).toHaveLength(1);
    expect(await listRecurringTransactions(userA)).toHaveLength(1);
    expect(await listTransactions(userA)).toHaveLength(1);
    expect((await listShoppingLists(userA)).lists).toHaveLength(1);
    expect(await listMealEntries(userA)).toHaveLength(1);
    expect((await getNutritionGoals(userA)).daily_calories).toBe(2100);

    // Cross-user undo blocked
    await expect(
      undoAiAction(userB, {
        messageId: assistantMessage.id,
        actionId: "all",
      })
    ).rejects.toThrow("Assistant message not found.");

    // Undo All cleanly reverts every created entity and restores preferences
    const undone = await undoAiAction(userA, {
      messageId: assistantMessage.id,
      actionId: "all",
    });
    expect(undone.revertedCount).toBe(
      assistantMessage.pending_confirmation.length
    );

    const revertedBundle = await getUserIdentityBundle(userA);
    expect(revertedBundle?.preferences.wake_time_local).toBe("06:30");
    expect(revertedBundle?.preferences.sleep_time_local).toBe("22:30");
    expect((await listRoutines(userA)).routines).toHaveLength(0);
    expect(await listTasks(userA)).toHaveLength(0);
    expect(await listReminders(userA)).toHaveLength(0);
    expect((await listHabitsWithLogs(userA)).habits).toHaveLength(0);
    expect((await listGoalsWithMilestones(userA)).goals).toHaveLength(0);
    expect((await listBudgets(userA)).budgets).toHaveLength(0);
    expect(await listRecurringTransactions(userA)).toHaveLength(0);
    expect(await listTransactions(userA)).toHaveLength(0);
    expect((await listShoppingLists(userA)).lists).toHaveLength(0);
    expect(await listMealEntries(userA)).toHaveLength(0);
    expect((await getNutritionGoals(userA)).daily_calories).toBe(2000);
  });

  it("supports preview mode with batch Apply All and Undo via /api/ai/* route handlers", async () => {
    mockGetAuth.mockResolvedValue({
      id: userA,
      email: "a@test.com",
      emailVerified: true,
    });

    const chatRes = await postChat(
      new NextRequest("http://localhost:3000/api/ai/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          message:
            "Task: prepare quarterly deck tomorrow at 11am. Spent 1200 on software.",
          executionMode: "preview",
        }),
      })
    );
    expect(chatRes.status).toBe(201);
    const { assistantMessage } = (await chatRes.json()) as {
      assistantMessage: {
        id: string;
        pending_confirmation: PendingConfirmationAction[];
      };
    };

    expect(assistantMessage.pending_confirmation).toHaveLength(2);
    expect(
      assistantMessage.pending_confirmation.every((a) => a.status === "pending")
    ).toBe(true);
    // Nothing written yet in preview mode!
    expect(await listTasks(userA)).toHaveLength(0);
    expect(await listTransactions(userA)).toHaveLength(0);

    // Batch Apply All
    const confirmRes = await postConfirm(
      new NextRequest("http://localhost:3000/api/ai/confirm-action", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          messageId: assistantMessage.id,
          actionId: "all",
          decision: "confirm",
        }),
      })
    );
    expect(confirmRes.status).toBe(200);
    expect(await listTasks(userA)).toHaveLength(1);
    expect(await listTransactions(userA)).toHaveLength(1);

    // Undo single action (the task)
    const taskActionId = assistantMessage.pending_confirmation.find(
      (a) => a.toolName === "create_task"
    )!.actionId;
    const undoRes = await postUndo(
      new NextRequest("http://localhost:3000/api/ai/undo-action", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          messageId: assistantMessage.id,
          actionId: taskActionId,
        }),
      })
    );
    expect(undoRes.status).toBe(200);
    expect(await listTasks(userA)).toHaveLength(0);
    // Transaction remains intact
    expect(await listTransactions(userA)).toHaveLength(1);
  });

  it("supports full CRUD tools across wallets, products, foods, meals, goals, and deletes with undo", async () => {
    const pending: PendingConfirmationAction[] = [];

    await executeValidatedAiTool(
      userA,
      "create_wallet",
      { name: "Main Bank", type: "bank", currency: "INR", opening_balance_minor: 500000 },
      pending
    );
    await executeValidatedAiTool(
      userA,
      "create_product",
      { name: "Toor Dal", category: "Pantry", default_unit: "kg", default_quantity: 2, initial_unit_price_minor: 16000 },
      pending
    );
    await executeValidatedAiTool(
      userA,
      "create_food_item",
      { name: "Paneer Bhurji", calories: 380, protein_g: 22, carbs_g: 8, fat_g: 28 },
      pending
    );
    await executeValidatedAiTool(
      userA,
      "create_meal",
      {
        title: "Protein Dinner",
        meal_slot: "dinner",
        planned_date_local: "2026-12-27",
        ingredients_json: [{ name: "Paneer", quantity: 200, unit: "g" }],
        push_to_shopping_list: true,
      },
      pending
    );

    const { assistantMessage } = await runAssistantTurn(
      userA,
      "Create task: review sprint.",
      { executionMode: "auto" }
    );
    const createdTaskId = assistantMessage.pending_confirmation[0]!.resultEntityId!;
    expect(await listTasks(userA)).toHaveLength(1);

    // Manually confirm the queued tools above via confirmOrDiscardAiAction
    const msgId = crypto.randomUUID();
    const state = loadHarnessState();
    state.collections.ai_messages = [
      ...(state.collections.ai_messages ?? []),
      {
        id: msgId,
        user_id: userA,
        conversation_id: crypto.randomUUID(),
        role: "assistant",
        content: "Batch tools",
        tool_calls: [],
        pending_confirmation: pending,
        created_at: new Date().toISOString(),
      },
    ];
    saveHarnessState(state);

    await confirmOrDiscardAiAction(userA, {
      messageId: msgId,
      actionId: "all",
      decision: "confirm",
    });

    expect(await listWallets(userA)).toHaveLength(1);
    expect((await listProducts(userA)).products).toHaveLength(1);
    expect(await listFoodItems(userA)).toHaveLength(1);
    expect(await listMeals(userA)).toHaveLength(1);
    expect((await listShoppingLists(userA)).lists).toHaveLength(1);

    // Delete the task via tool + confirm, then undo to restore it
    const delPending: PendingConfirmationAction[] = [];
    await executeValidatedAiTool(
      userA,
      "delete_task",
      { task_id: createdTaskId },
      delPending
    );
    const delMsgId = crypto.randomUUID();
    const s2 = loadHarnessState();
    s2.collections.ai_messages = [
      ...(s2.collections.ai_messages ?? []),
      {
        id: delMsgId,
        user_id: userA,
        conversation_id: crypto.randomUUID(),
        role: "assistant",
        content: "Delete task",
        tool_calls: [],
        pending_confirmation: delPending,
        created_at: new Date().toISOString(),
      },
    ];
    saveHarnessState(s2);

    await confirmOrDiscardAiAction(userA, {
      messageId: delMsgId,
      actionId: "all",
      decision: "confirm",
    });
    expect(await listTasks(userA)).toHaveLength(0);

    await undoAiAction(userA, { messageId: delMsgId, actionId: "all" });
    expect(await listTasks(userA)).toHaveLength(1);
  });
});
