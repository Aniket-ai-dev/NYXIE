import crypto from "node:crypto";
import { generateText, stepCountIs, type ModelMessage } from "ai";
import type { ModuleKey } from "@/lib/config";
import { decryptSecret, encryptSecret } from "@/lib/crypto/encryption";
import { formatUtcInUserTz, getLocalDateKey } from "@/lib/date";
import { isFirebaseConfigured, isLocalHarnessAllowed } from "@/lib/env";
import { getAdminDb } from "@/lib/firebase/admin";
import { userCollection, userMetaDoc } from "@/lib/firebase/firestore";
import { recordAuditLog } from "@/lib/security/audit";
import { AppHttpError, sanitizePlainText } from "@/lib/security/sanitize";
import {
  createBudget,
  createRecurringTransaction,
  createTransaction,
  createWallet,
  deleteBudget,
  deleteRecurringTransaction,
  deleteTransaction,
  deleteWallet,
  getBudgetById,
  getRecurringTransactionById,
  getTransactionById,
  listBudgets,
  listRecurringTransactions,
  listWallets,
  updateBudget,
  updateRecurringTransaction,
  updateTransaction,
} from "@/modules/finance/service";
import type { BudgetRow, RecurringTransactionRow, TransactionRow } from "@/modules/finance/types";
import {
  addGoalMilestone,
  createGoal,
  deleteGoal,
  deleteGoalMilestone,
  getGoalById,
  getGoalMilestoneById,
  listGoalsWithMilestones,
  toggleGoalMilestone,
  updateGoalProgress,
} from "@/modules/goals/service";
import type { GoalMilestoneRow, GoalRow } from "@/modules/goals/types";
import {
  createHabit,
  deleteHabit,
  deleteHabitLog,
  getHabitById,
  getHabitLogByDate,
  listHabitsWithLogs,
  logHabitProgress,
  updateHabit,
} from "@/modules/habits/service";
import type { HabitLogRow, HabitRow } from "@/modules/habits/types";
import {
  getNotificationPreferences,
  saveNotificationPreferences,
} from "@/modules/notifications/scheduler";
import type { NotificationPreferencesRow } from "@/modules/notifications/types";
import {
  createFoodItem,
  createMeal,
  createMealEntry,
  deleteFoodItem,
  deleteMeal,
  deleteMealEntry,
  getFoodItemById,
  getMealById,
  getMealEntryById,
  getNutritionGoals,
  listFoodItems,
  listMeals,
  pushMealIngredientsToShoppingList,
  saveNutritionGoals,
  updateFoodItem,
  updateMeal,
  updateMealEntry,
} from "@/modules/nutrition/service";
import type {
  FoodItemRow,
  MealEntryRow,
  MealRow,
  NutritionGoalsRow,
} from "@/modules/nutrition/types";
import {
  addShoppingListItem,
  confirmShoppingListPurchase,
  createProduct,
  createShoppingList,
  deleteProduct,
  deleteShoppingList,
  deleteShoppingListItem,
  getProductById,
  getShoppingListDetail,
  getShoppingListItemById,
  listShoppingLists,
  recordProductPrice,
  updateProduct,
  updateShoppingListItem,
} from "@/modules/ration/service";
import type {
  ProductRow,
  ShoppingListItemRow,
  ShoppingListRow,
} from "@/modules/ration/types";
import {
  addRoutineItem,
  createReminder,
  createRoutine,
  createTask,
  deleteReminder,
  deleteRoutine,
  deleteRoutineItem,
  deleteTask,
  getReminderById,
  getRoutineById,
  getRoutineItemById,
  getTaskById,
  listReminders,
  listRoutines,
  listTasks,
  updateReminder,
  updateRoutine,
  updateRoutineItem,
  updateTask,
} from "@/modules/routine/service";
import type {
  ReminderRow,
  RoutineItemRow,
  RoutineRow,
  TaskRow,
} from "@/modules/routine/types";
import {
  getHarnessCollection,
  mutateHarnessCollection,
} from "@/services/database/harness";
import {
  ensureModulesEnabled,
  getUserIdentityBundle,
  patchUserSchedulePreferences,
} from "@/services/database/identity";
import type { UserPreferencesRow } from "@/types/database";
import {
  parseParagraphWithLocalEngine,
  type LocalParserContext,
} from "./local-parser";
import {
  buildProviderLanguageModel,
  createLanguageModelFromApiKey,
  decryptConnectionApiKey,
  fetchAvailableModelsForApiKey,
  LEGACY_MODEL_FALLBACKS,
  PROVIDER_MODEL_CATALOG,
  resolveServerEnvLanguageModel,
  toSafeConnectionDTO,
} from "./providers";
import { aiToolSchemas, buildAiToolSet, getMutationMeta } from "./tools";
import type {
  AiConnectionRow,
  AiConsentScopes,
  AiConversationRow,
  AiMessageMeta,
  AiMessageRow,
  AiPreferencesRow,
  AiProviderName,
  AiUndoSnapshot,
  AiUsageLogRow,
  PendingAiMutationType,
  PendingConfirmationAction,
  SafeAiConnectionDTO,
} from "./types";

/**
 * Server-enforced mandatory confirmation gate (FIX-004).
 * Even if a user opts into `auto_apply_mutations: true` for low-risk edits,
 * destructive, financial, and account/preference mutations ALWAYS require
 * explicit user confirmation via POST /api/ai/confirm-action.
 */
export const ALWAYS_CONFIRM_AI_TOOLS: ReadonlySet<PendingAiMutationType> =
  new Set<PendingAiMutationType>([
    "delete_budget",
    "delete_transaction",
    "delete_routine",
    "delete_routine_step",
    "delete_task",
    "delete_reminder",
    "delete_habit",
    "delete_goal",
    "delete_product",
    "delete_shopping_list",
    "delete_shopping_list_item",
    "delete_food_item",
    "delete_meal",
    "delete_meal_entry",
    "delete_recurring_transaction",
    "confirm_shopping_list_purchase",
    "create_transaction",
    "update_transaction",
    "create_wallet",
    "create_budget",
    "update_budget",
    "create_recurring_transaction",
    "update_recurring_transaction",
    "update_schedule_preferences",
    "update_notification_preferences",
  ]);

function defaultAiPreferences(userId: string): AiPreferencesRow {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    user_id: userId,
    ai_enabled: false,
    preferred_provider: "google",
    preferred_model_id: PROVIDER_MODEL_CATALOG.google.defaultModel,
    allow_insights_on_dashboard: false,
    auto_apply_mutations: false,
    consent_scopes: {
      nutrition: false,
      wellness: false,
      reflections: false,
      finance: false,
    },
    created_at: now,
    updated_at: now,
  };
}

export async function getAiPreferences(
  userId: string
): Promise<AiPreferencesRow> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const ref = userMetaDoc(db, userId, "ai_preferences");
    const snap = await ref.get();
    if (snap.exists) {
      const row = snap.data() as AiPreferencesRow;
      return {
        ...row,
        auto_apply_mutations: row.auto_apply_mutations ?? false,
        consent_scopes: {
          nutrition: row.consent_scopes?.nutrition ?? false,
          wellness: row.consent_scopes?.wellness ?? false,
          reflections: row.consent_scopes?.reflections ?? false,
          finance: row.consent_scopes?.finance ?? false,
        },
      };
    }
    const def = defaultAiPreferences(userId);
    await ref.set(def);
    return def;
  }

  if (!isLocalHarnessAllowed()) return defaultAiPreferences(userId);
  const existing = getHarnessCollection<AiPreferencesRow>(
    "ai_preferences",
    userId
  )[0];
  if (existing) {
    return {
      ...existing,
      auto_apply_mutations: existing.auto_apply_mutations ?? false,
      consent_scopes: {
        nutrition: existing.consent_scopes?.nutrition ?? false,
        wellness: existing.consent_scopes?.wellness ?? false,
        reflections: existing.consent_scopes?.reflections ?? false,
        finance: existing.consent_scopes?.finance ?? false,
      },
    };
  }
  return mutateHarnessCollection<AiPreferencesRow>(
    "ai_preferences",
    userId,
    (rows) => {
      const def = defaultAiPreferences(userId);
      return { nextRows: [...rows, def], result: def };
    }
  ) as AiPreferencesRow;
}

async function syncConnectionModelId(
  userId: string,
  provider: AiProviderName,
  modelId: string
): Promise<void> {
  const cleanModel = sanitizePlainText(modelId, 80);
  if (!cleanModel) return;
  const now = new Date().toISOString();
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return;
    const ref = userCollection(db, userId, "ai_connections").doc(provider);
    const snap = await ref.get();
    if (snap.exists) {
      await ref.update({ model_id: cleanModel, updated_at: now });
    }
    return;
  }
  if (!isLocalHarnessAllowed()) return;
  mutateHarnessCollection<AiConnectionRow>("ai_connections", userId, (rows) => ({
    nextRows: rows.map((r) =>
      r.user_id === userId && r.provider === provider
        ? { ...r, model_id: cleanModel, updated_at: now }
        : r
    ),
    result: true,
  }));
}

export async function saveAiPreferences(
  userId: string,
  patch: {
    ai_enabled: boolean;
    preferred_provider: AiProviderName;
    preferred_model_id: string;
    allow_insights_on_dashboard: boolean;
    auto_apply_mutations?: boolean;
    consent_scopes?: Partial<AiConsentScopes>;
  }
): Promise<AiPreferencesRow> {
  const now = new Date().toISOString();
  const resolveConsent = (existing?: AiConsentScopes): AiConsentScopes => ({
    nutrition: patch.consent_scopes?.nutrition ?? existing?.nutrition ?? false,
    wellness: patch.consent_scopes?.wellness ?? existing?.wellness ?? false,
    reflections:
      patch.consent_scopes?.reflections ?? existing?.reflections ?? false,
    finance: patch.consent_scopes?.finance ?? existing?.finance ?? false,
  });
  let saved: AiPreferencesRow;
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const ref = userMetaDoc(db, userId, "ai_preferences");
    const snap = await ref.get();
    const existing = snap.exists ? (snap.data() as AiPreferencesRow) : null;
    const next: AiPreferencesRow = {
      id: existing?.id ?? userId,
      user_id: userId,
      ai_enabled: patch.ai_enabled,
      preferred_provider: patch.preferred_provider,
      preferred_model_id: patch.preferred_model_id,
      allow_insights_on_dashboard: patch.allow_insights_on_dashboard,
      auto_apply_mutations:
        patch.auto_apply_mutations ?? existing?.auto_apply_mutations ?? false,
      consent_scopes: resolveConsent(existing?.consent_scopes),
      created_at: existing?.created_at ?? now,
      updated_at: now,
    };
    await ref.set(next);
    saved = next;
  } else if (isLocalHarnessAllowed()) {
    saved = mutateHarnessCollection<AiPreferencesRow>(
      "ai_preferences",
      userId,
      (rows, userRows) => {
        const current = userRows[0];
        const next: AiPreferencesRow = {
          id: current?.id ?? crypto.randomUUID(),
          user_id: userId,
          ai_enabled: patch.ai_enabled,
          preferred_provider: patch.preferred_provider,
          preferred_model_id: patch.preferred_model_id,
          allow_insights_on_dashboard: patch.allow_insights_on_dashboard,
          auto_apply_mutations:
            patch.auto_apply_mutations ?? current?.auto_apply_mutations ?? false,
          consent_scopes: resolveConsent(current?.consent_scopes),
          created_at: current?.created_at ?? now,
          updated_at: now,
        };
        return {
          nextRows: [...rows.filter((r) => r.user_id !== userId), next],
          result: next,
        };
      }
    ) as AiPreferencesRow;
  } else {
    throw new AppHttpError("Database unavailable", 503);
  }

  await syncConnectionModelId(
    userId,
    saved.preferred_provider,
    saved.preferred_model_id
  );
  return saved;
}

export async function listSafeAiConnections(
  userId: string
): Promise<SafeAiConnectionDTO[]> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return [];
    const snap = await userCollection(db, userId, "ai_connections")
      .orderBy("created_at", "asc")
      .get();
    return snap.docs.map((d) =>
      toSafeConnectionDTO(d.data() as AiConnectionRow)
    );
  }
  if (!isLocalHarnessAllowed()) return [];
  return getHarnessCollection<AiConnectionRow>("ai_connections", userId).map(
    toSafeConnectionDTO
  );
}

async function getRawConnectionForProvider(
  userId: string,
  provider: AiProviderName
): Promise<AiConnectionRow | null> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return null;
    const snap = await userCollection(db, userId, "ai_connections")
      .doc(provider)
      .get();
    if (!snap.exists) return null;
    const row = snap.data() as AiConnectionRow;
    return row.is_active ? row : null;
  }
  if (!isLocalHarnessAllowed()) return null;
  return (
    getHarnessCollection<AiConnectionRow>("ai_connections", userId).find(
      (c) => c.provider === provider && c.is_active
    ) ?? null
  );
}

export async function saveEncryptedAiConnection(
  userId: string,
  input: {
    provider: AiProviderName;
    modelId: string;
    label: string;
    apiKey: string;
  },
  overrideEncryptionKey?: string
): Promise<SafeAiConnectionDTO> {
  const encrypted = encryptSecret(input.apiKey, overrideEncryptionKey);
  const now = new Date().toISOString();
  const cleanLabel = sanitizePlainText(input.label || "Default Key", 60);
  const cleanModel = sanitizePlainText(
    input.modelId || PROVIDER_MODEL_CATALOG[input.provider].defaultModel,
    80
  );

  let saved: AiConnectionRow;
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const ref = userCollection(db, userId, "ai_connections").doc(
      input.provider
    );
    const snap = await ref.get();
    const existing = snap.exists ? (snap.data() as AiConnectionRow) : null;
    saved = {
      id: input.provider,
      user_id: userId,
      provider: input.provider,
      model_id: cleanModel,
      label: cleanLabel,
      encrypted_key: encrypted.encryptedKey,
      key_iv: encrypted.keyIv,
      key_auth_tag: encrypted.keyAuthTag,
      key_last4: encrypted.keyLast4,
      is_active: true,
      last_validated_at: now,
      created_at: existing?.created_at ?? now,
      updated_at: now,
    };
    await ref.set(saved);
  } else if (isLocalHarnessAllowed()) {
    saved = mutateHarnessCollection<AiConnectionRow>(
      "ai_connections",
      userId,
      (rows) => {
        const existing = rows.find(
          (r) => r.user_id === userId && r.provider === input.provider
        );
        const row: AiConnectionRow = {
          id: existing?.id ?? crypto.randomUUID(),
          user_id: userId,
          provider: input.provider,
          model_id: cleanModel,
          label: cleanLabel,
          encrypted_key: encrypted.encryptedKey,
          key_iv: encrypted.keyIv,
          key_auth_tag: encrypted.keyAuthTag,
          key_last4: encrypted.keyLast4,
          is_active: true,
          last_validated_at: now,
          created_at: existing?.created_at ?? now,
          updated_at: now,
        };
        return {
          nextRows: [
            ...rows.filter(
              (r) => !(r.user_id === userId && r.provider === input.provider)
            ),
            row,
          ],
          result: row,
        };
      }
    ) as AiConnectionRow;
  } else {
    throw new AppHttpError("Database unavailable", 503);
  }

  await recordAuditLog({
    userId,
    action: "ai.key_saved",
    entityType: "ai_connection",
    entityId: saved.id,
    metadata: {
      provider: saved.provider,
      key_last4: saved.key_last4,
    },
  });

  return toSafeConnectionDTO(saved);
}

export async function removeAiConnection(
  userId: string,
  connectionId: string
): Promise<void> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const ref = userCollection(db, userId, "ai_connections").doc(connectionId);
    const snap = await ref.get();
    if (!snap.exists) throw new AppHttpError("AI connection not found", 404);
    await ref.delete();
  } else if (isLocalHarnessAllowed()) {
    const removed = mutateHarnessCollection<AiConnectionRow>(
      "ai_connections",
      userId,
      (rows) => {
        const exists = rows.some(
          (r) => r.id === connectionId && r.user_id === userId
        );
        if (!exists) return { nextRows: rows, result: false };
        return {
          nextRows: rows.filter((r) => r.id !== connectionId),
          result: true,
        };
      }
    ) as boolean;
    if (!removed) throw new AppHttpError("AI connection not found", 404);
  }

  await recordAuditLog({
    userId,
    action: "ai.key_removed",
    entityType: "ai_connection",
    entityId: connectionId,
  });
}

export async function listAiUsageLogs(
  userId: string
): Promise<AiUsageLogRow[]> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return [];
    const snap = await userCollection(db, userId, "ai_usage_logs")
      .orderBy("created_at", "desc")
      .limit(30)
      .get();
    return snap.docs.map((d) => d.data()) as AiUsageLogRow[];
  }
  if (!isLocalHarnessAllowed()) return [];
  return getHarnessCollection<AiUsageLogRow>("ai_usage_logs", userId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 30);
}

export async function recordAiUsageLog(
  userId: string,
  entry: Omit<AiUsageLogRow, "id" | "user_id" | "created_at">
): Promise<void> {
  const now = new Date().toISOString();
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return;
    const ref = userCollection(db, userId, "ai_usage_logs").doc();
    await ref.set({
      id: ref.id,
      user_id: userId,
      ...entry,
      created_at: now,
    });
    return;
  }
  if (!isLocalHarnessAllowed()) return;
  mutateHarnessCollection<AiUsageLogRow>("ai_usage_logs", userId, (rows) => {
    const row: AiUsageLogRow = {
      id: crypto.randomUUID(),
      user_id: userId,
      ...entry,
      created_at: now,
    };
    return { nextRows: [...rows, row], result: row };
  });
}

export async function listAiMessages(userId: string): Promise<AiMessageRow[]> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return [];
    const snap = await userCollection(db, userId, "ai_messages")
      .orderBy("created_at", "asc")
      .limit(60)
      .get();
    return snap.docs.map((d) => d.data()) as AiMessageRow[];
  }
  if (!isLocalHarnessAllowed()) return [];
  return getHarnessCollection<AiMessageRow>("ai_messages", userId)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .slice(-60);
}

async function ensureConversation(
  userId: string,
  provider: string,
  modelId: string
): Promise<AiConversationRow> {
  const now = new Date().toISOString();
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const snap = await userCollection(db, userId, "ai_conversations")
      .orderBy("updated_at", "desc")
      .limit(1)
      .get();
    if (!snap.empty) return snap.docs[0]!.data() as AiConversationRow;

    const ref = userCollection(db, userId, "ai_conversations").doc();
    const conv: AiConversationRow = {
      id: ref.id,
      user_id: userId,
      title: "Personal Assistant",
      provider,
      model_id: modelId,
      created_at: now,
      updated_at: now,
    };
    await ref.set(conv);
    return conv;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const existing = getHarnessCollection<AiConversationRow>(
    "ai_conversations",
    userId
  )[0];
  if (existing) return existing;
  return mutateHarnessCollection<AiConversationRow>(
    "ai_conversations",
    userId,
    (rows) => {
      const conv: AiConversationRow = {
        id: crypto.randomUUID(),
        user_id: userId,
        title: "Personal Assistant",
        provider,
        model_id: modelId,
        created_at: now,
        updated_at: now,
      };
      return { nextRows: [...rows, conv], result: conv };
    }
  ) as AiConversationRow;
}

async function saveAiMessage(
  userId: string,
  input: Omit<AiMessageRow, "id" | "user_id" | "created_at">
): Promise<AiMessageRow> {
  const now = new Date().toISOString();
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const ref = userCollection(db, userId, "ai_messages").doc();
    const msg: AiMessageRow = {
      id: ref.id,
      user_id: userId,
      ...input,
      created_at: now,
    };
    await ref.set(msg);
    return msg;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  return mutateHarnessCollection<AiMessageRow>(
    "ai_messages",
    userId,
    (rows) => {
      const msg: AiMessageRow = {
        id: crypto.randomUUID(),
        user_id: userId,
        ...input,
        created_at: now,
      };
      return { nextRows: [...rows, msg], result: msg };
    }
  ) as AiMessageRow;
}

async function getAiMessageById(
  userId: string,
  messageId: string
): Promise<AiMessageRow | null> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const snap = await userCollection(db, userId, "ai_messages")
      .doc(messageId)
      .get();
    return snap.exists ? (snap.data() as AiMessageRow) : null;
  }
  if (isLocalHarnessAllowed()) {
    return (
      getHarnessCollection<AiMessageRow>("ai_messages", userId).find(
        (m) => m.id === messageId
      ) ?? null
    );
  }
  return null;
}

async function claimPendingActionsInMessage(
  userId: string,
  messageId: string,
  actionId: string,
  targetStatus: "pending" | "confirmed"
): Promise<{
  msg: AiMessageRow;
  claimedIds: string[];
}> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable.", 503);
    const ref = db
      .collection("users")
      .doc(userId)
      .collection("ai_messages")
      .doc(messageId);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) {
        throw new AppHttpError("Assistant message not found.", 404, "NOT_FOUND");
      }
      const row = snap.data() as AiMessageRow;
      const pending = row.pending_confirmation ?? [];
      if (actionId !== "all") {
        const idx = pending.findIndex((a) => a.actionId === actionId);
        if (idx === -1) {
          throw new AppHttpError(
            targetStatus === "pending"
              ? "Pending confirmation action not found."
              : "Action not found.",
            404,
            "NOT_FOUND"
          );
        }
        const current = pending[idx]!;
        if (current.status !== targetStatus) {
          return { msg: row, claimedIds: [] };
        }
        const nextPending = pending.map((a, i) =>
          i === idx
            ? {
                ...a,
                status: (targetStatus === "pending"
                  ? "confirming"
                  : "reverting") as PendingConfirmationAction["status"],
              }
            : a
        );
        tx.update(ref, { pending_confirmation: nextPending });
        return {
          msg: { ...row, pending_confirmation: nextPending },
          claimedIds: [actionId],
        };
      }
      const claimedIds: string[] = [];
      const nextPending = pending.map((a) => {
        if (
          a.status === targetStatus &&
          (targetStatus === "pending" || Boolean(a.undoSnapshot))
        ) {
          claimedIds.push(a.actionId);
          return {
            ...a,
            status: (targetStatus === "pending"
              ? "confirming"
              : "reverting") as PendingConfirmationAction["status"],
          };
        }
        return a;
      });
      if (claimedIds.length > 0) {
        tx.update(ref, { pending_confirmation: nextPending });
      }
      return { msg: { ...row, pending_confirmation: nextPending }, claimedIds };
    });
  }

  const msg = await getAiMessageById(userId, messageId);
  if (!msg) {
    throw new AppHttpError("Assistant message not found.", 404, "NOT_FOUND");
  }
  const claimedIds: string[] = [];
  if (actionId !== "all") {
    const target = msg.pending_confirmation.find((a) => a.actionId === actionId);
    if (!target) {
      throw new AppHttpError(
        targetStatus === "pending"
          ? "Pending confirmation action not found."
          : "Action not found.",
        404,
        "NOT_FOUND"
      );
    }
    if (target.status === targetStatus) claimedIds.push(actionId);
  } else {
    for (const a of msg.pending_confirmation) {
      if (
        a.status === targetStatus &&
        (targetStatus === "pending" || Boolean(a.undoSnapshot))
      ) {
        claimedIds.push(a.actionId);
      }
    }
  }
  return { msg, claimedIds };
}

async function persistUpdatedMessagePending(
  userId: string,
  messageId: string,
  nextPending: PendingConfirmationAction[],
  autoEnabledModules?: ModuleKey[]
): Promise<void> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable.", 503);
    const ref = db
      .collection("users")
      .doc(userId)
      .collection("ai_messages")
      .doc(messageId);
    const updatesById = new Map(nextPending.map((a) => [a.actionId, a]));
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return;
      const existing = snap.data() as AiMessageRow;
      const merged = (existing.pending_confirmation ?? []).map(
        (cur) => updatesById.get(cur.actionId) ?? cur
      );
      const patch: Record<string, unknown> = { pending_confirmation: merged };
      if (autoEnabledModules?.length && existing.meta) {
        patch.meta = {
          ...existing.meta,
          autoEnabledModules: Array.from(
            new Set([
              ...(existing.meta.autoEnabledModules ?? []),
              ...autoEnabledModules,
            ])
          ),
        };
      }
      tx.update(ref, patch);
    });
    return;
  }

  if (isLocalHarnessAllowed()) {
    const updatesById = new Map(nextPending.map((a) => [a.actionId, a]));
    mutateHarnessCollection<AiMessageRow>("ai_messages", userId, (rows) => ({
      nextRows: rows.map((r) => {
        if (r.id === messageId && r.user_id === userId) {
          const merged = (r.pending_confirmation ?? []).map(
            (cur) => updatesById.get(cur.actionId) ?? cur
          );
          const nextMeta =
            r.meta && autoEnabledModules?.length
              ? {
                  ...r.meta,
                  autoEnabledModules: Array.from(
                    new Set([
                      ...(r.meta.autoEnabledModules ?? []),
                      ...autoEnabledModules,
                    ])
                  ),
                }
              : r.meta;
          return {
            ...r,
            pending_confirmation: merged,
            ...(nextMeta ? { meta: nextMeta } : {}),
          };
        }
        return r;
      }),
      result: true,
    }));
  }
}

export async function buildWorkspaceContext(
  userId: string,
  consentScopes?: AiConsentScopes
): Promise<{
  promptContextText: string;
  parserContext: LocalParserContext;
}> {
  const effectiveConsent: AiConsentScopes = {
    nutrition: consentScopes?.nutrition ?? false,
    wellness: consentScopes?.wellness ?? false,
    reflections: consentScopes?.reflections ?? false,
    finance: consentScopes?.finance ?? false,
  };
  const excludedScopes = [
    ...(!effectiveConsent.finance ? ["finance"] : []),
    ...(!effectiveConsent.nutrition ? ["nutrition"] : []),
    ...(!effectiveConsent.wellness ? ["wellness"] : []),
    ...(!effectiveConsent.reflections ? ["reflections"] : []),
  ];

  const [
    identity,
    tasks,
    { routines },
    reminders,
    { habits },
    { goals },
    { budgets },
    wallets,
    { lists },
    meals,
    foods,
    recurring,
  ] = await Promise.all([
    getUserIdentityBundle(userId),
    listTasks(userId),
    listRoutines(userId),
    listReminders(userId),
    listHabitsWithLogs(userId),
    listGoalsWithMilestones(userId),
    listBudgets(userId),
    listWallets(userId),
    listShoppingLists(userId),
    listMeals(userId),
    listFoodItems(userId),
    listRecurringTransactions(userId),
  ]);

  const now = new Date();
  const timezone = identity?.preferences.timezone ?? "Asia/Kolkata";
  const currency = identity?.preferences.currency ?? "INR";
  const todayLocal = getLocalDateKey(now, timezone);
  const localTime = formatUtcInUserTz(now, timezone, "HH:mm");
  const weekday = formatUtcInUserTz(now, timezone, "EEEE");

  // External LLM prompt context strictly honors default-OFF consent_scopes.
  // Future-Self Letters, daily reflections, and transaction notes are never included.
  const summary = {
    nowUtcIso: now.toISOString(),
    todayLocal,
    localTime,
    weekday,
    timezone,
    currency,
    wakeTimeLocal: identity?.preferences.wake_time_local ?? "06:30",
    sleepTimeLocal: identity?.preferences.sleep_time_local ?? "22:30",
    enabledModules: identity?.preferences.enabled_modules ?? null,
    excludedScopes,
    existing: {
      routines: routines.slice(0, 15).map((r) => ({
        id: r.id,
        title: r.title,
        start: r.start_time_local,
        rrule: r.rrule_text,
      })),
      openTasks: tasks
        .filter((t) => t.status !== "completed" && t.status !== "archived")
        .slice(0, 20)
        .map((t) => ({ id: t.id, title: t.title, dueAt: t.due_at })),
      reminders: reminders
        .filter((r) => r.status === "active" || r.status === "snoozed")
        .slice(0, 15)
        .map((r) => ({ id: r.id, title: r.title, remindAt: r.remind_at })),
      habits: habits.slice(0, 15).map((h) => ({
        id: h.id,
        title: h.title,
        type: h.tracking_type,
        target: h.target_value,
      })),
      goals: goals.slice(0, 15).map((g) => ({
        id: g.id,
        title: g.title,
        current: g.current_value,
        target: g.target_value,
        unit: g.unit_label,
      })),
      ...(effectiveConsent.finance
        ? {
            wallets: wallets.slice(0, 10).map((w) => ({
              id: w.id,
              name: w.name,
              currency: w.currency,
            })),
            budgets: budgets.slice(0, 10).map((b) => ({
              id: b.id,
              name: b.name,
              limitMinor: b.total_limit_minor,
            })),
            recurringBills: recurring.slice(0, 10).map((rc) => ({
              id: rc.id,
              title: rc.title,
              amountMinor: rc.amount_minor,
            })),
          }
        : {}),
      shoppingLists: lists.slice(0, 10).map((l) => ({
        id: l.id,
        title: l.title,
        status: l.status,
      })),
      ...(effectiveConsent.nutrition
        ? {
            meals: meals.slice(0, 10).map((m) => ({
              id: m.id,
              title: m.title,
              slot: m.meal_slot,
              date: m.planned_date_local,
            })),
            foods: foods.slice(0, 10).map((f) => ({
              id: f.id,
              name: f.name,
              kcal: f.calories,
            })),
          }
        : {}),
    },
  };

  return {
    promptContextText: JSON.stringify(summary),
    parserContext: {
      userId,
      timezone,
      currency,
      todayLocal,
      tasks,
      routines,
      habits,
      goals,
      shoppingLists: lists,
    },
  };
}

// ============================================================================
// Mutation Execution + Rollback Snapshot Engine
// ============================================================================

async function executeSingleAiMutation(
  userId: string,
  target: PendingConfirmationAction
): Promise<{
  createdId?: string;
  undoSnapshot: AiUndoSnapshot | null;
  autoEnabledModules: ModuleKey[];
}> {
  const idempotencyKey = `ai-confirm:${target.actionId}`;
  const meta = getMutationMeta(target.toolName);
  const modulesToEnable: ModuleKey[] = meta.moduleKey ? [meta.moduleKey] : [];

  let createdId: string | undefined;
  let undoSnapshot: AiUndoSnapshot | null = null;

  switch (target.toolName) {
    case "update_schedule_preferences": {
      const args = aiToolSchemas.update_schedule_preferences.parse(
        target.payload
      );
      if (args.enabled_modules) {
        for (const [k, v] of Object.entries(args.enabled_modules)) {
          if (v === true) modulesToEnable.push(k as ModuleKey);
        }
      }
      const { previousPreferences } = await patchUserSchedulePreferences(
        userId,
        args
      );
      createdId = previousPreferences.id;
      undoSnapshot = {
        kind: "restore_preferences",
        module: "preferences",
        entityType: "user_preferences",
        entityId: previousPreferences.id,
        previousData: previousPreferences as unknown as Record<string, unknown>,
      };
      break;
    }

    case "update_notification_preferences": {
      const args = aiToolSchemas.update_notification_preferences.parse(
        target.payload
      );
      const prev = await getNotificationPreferences(userId);
      const saved = await saveNotificationPreferences(userId, {
        push_enabled: args.push_enabled ?? prev.push_enabled,
        in_app_enabled: args.in_app_enabled ?? prev.in_app_enabled,
        quiet_hours_enabled:
          args.quiet_hours_enabled ?? prev.quiet_hours_enabled,
        quiet_start_local: args.quiet_start_local ?? prev.quiet_start_local,
        quiet_end_local: args.quiet_end_local ?? prev.quiet_end_local,
        timezone: args.timezone ?? prev.timezone,
        daily_summary_enabled:
          args.daily_summary_enabled ?? prev.daily_summary_enabled,
        daily_summary_time_local:
          args.daily_summary_time_local ?? prev.daily_summary_time_local,
        category_settings: prev.category_settings,
      });
      createdId = saved.id;
      undoSnapshot = {
        kind: "restore_notification_preferences",
        module: "notifications",
        entityType: "notification_preferences",
        entityId: saved.id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "create_routine": {
      const args = aiToolSchemas.create_routine.parse(target.payload);
      const routine = await createRoutine(
        userId,
        {
          title: args.title,
          description: args.description,
          is_template: false,
          is_paused: args.is_paused,
          rrule_text: args.rrule_text,
          timezone: args.timezone,
          start_time_local: args.start_time_local,
          sort_order: 0,
        },
        idempotencyKey
      );
      let runningOffset = 0;
      for (let i = 0; i < args.steps.length; i++) {
        const s = args.steps[i]!;
        const offset = s.time_offset_minutes ?? runningOffset;
        await addRoutineItem(
          userId,
          routine.id,
          {
            title: s.title,
            duration_minutes: s.duration_minutes,
            time_offset_minutes: offset,
            sort_order: i,
            notes: s.notes,
          },
          `${idempotencyKey}:step:${i}`
        );
        runningOffset = offset + s.duration_minutes;
      }
      createdId = routine.id;
      undoSnapshot = {
        kind: "delete_entity",
        module: "routine",
        entityType: "routine",
        entityId: routine.id,
      };
      break;
    }

    case "update_routine": {
      const args = aiToolSchemas.update_routine.parse(target.payload);
      const prev = await getRoutineById(userId, args.routine_id);
      if (!prev) throw new AppHttpError("Routine not found", 404, "NOT_FOUND");
      const { routine_id, ...patch } = args;
      const updated = await updateRoutine(userId, routine_id, patch);
      createdId = updated.id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "routine",
        entityType: "routine",
        entityId: updated.id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "delete_routine": {
      const args = aiToolSchemas.delete_routine.parse(target.payload);
      const prev = await getRoutineById(userId, args.routine_id);
      if (!prev) throw new AppHttpError("Routine not found", 404, "NOT_FOUND");
      const { itemsByRoutine } = await listRoutines(userId);
      const prevSteps = itemsByRoutine[args.routine_id] ?? [];
      await deleteRoutine(userId, args.routine_id);
      createdId = args.routine_id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "routine",
        entityType: "routine_deleted",
        entityId: args.routine_id,
        previousData: { routine: prev, steps: prevSteps },
      };
      break;
    }

    case "add_routine_step": {
      const args = aiToolSchemas.add_routine_step.parse(target.payload);
      const step = await addRoutineItem(
        userId,
        args.routine_id,
        {
          title: args.title,
          duration_minutes: args.duration_minutes,
          time_offset_minutes: args.time_offset_minutes,
          sort_order: 0,
          notes: args.notes,
        },
        idempotencyKey
      );
      createdId = step.id;
      undoSnapshot = {
        kind: "delete_entity",
        module: "routine",
        entityType: "routine_step",
        entityId: step.id,
        parentId: args.routine_id,
      };
      break;
    }

    case "update_routine_step": {
      const args = aiToolSchemas.update_routine_step.parse(target.payload);
      const prev = await getRoutineItemById(
        userId,
        args.routine_id,
        args.step_id
      );
      if (!prev) {
        throw new AppHttpError("Routine step not found", 404, "NOT_FOUND");
      }
      const { routine_id, step_id, ...patch } = args;
      const updated = await updateRoutineItem(userId, routine_id, step_id, patch);
      createdId = updated.id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "routine",
        entityType: "routine_step",
        entityId: updated.id,
        parentId: routine_id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "delete_routine_step": {
      const args = aiToolSchemas.delete_routine_step.parse(target.payload);
      const prev = await getRoutineItemById(
        userId,
        args.routine_id,
        args.step_id
      );
      if (!prev) {
        throw new AppHttpError("Routine step not found", 404, "NOT_FOUND");
      }
      await deleteRoutineItem(userId, args.routine_id, args.step_id);
      createdId = args.step_id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "routine",
        entityType: "routine_step_deleted",
        entityId: args.step_id,
        parentId: args.routine_id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "create_task": {
      const args = aiToolSchemas.create_task.parse(target.payload);
      const task = await createTask(
        userId,
        {
          title: args.title,
          notes: args.notes,
          category: args.category,
          priority: args.priority,
          status: args.status,
          due_at: args.due_at ?? null,
          start_at: args.start_at ?? null,
          end_at: args.end_at ?? null,
          estimated_minutes: args.estimated_minutes ?? null,
          rrule_text: args.rrule_text ?? null,
          timezone: args.timezone,
          color_tag: args.color_tag ?? null,
          checklist: args.checklist?.map((c, idx) => ({
            id: `${target.actionId}:chk:${idx}`,
            label: c.label,
            done: c.done,
          })),
        },
        idempotencyKey
      );
      createdId = task.id;
      undoSnapshot = {
        kind: "delete_entity",
        module: "routine",
        entityType: "task",
        entityId: task.id,
      };
      break;
    }

    case "update_task": {
      const args = aiToolSchemas.update_task.parse(target.payload);
      const prev = await getTaskById(userId, args.task_id);
      if (!prev) throw new AppHttpError("Task not found", 404, "NOT_FOUND");
      const { task_id, ...patch } = args;
      const updated = await updateTask(userId, task_id, patch);
      createdId = updated.id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "routine",
        entityType: "task",
        entityId: updated.id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "delete_task": {
      const args = aiToolSchemas.delete_task.parse(target.payload);
      const prev = await getTaskById(userId, args.task_id);
      if (!prev) throw new AppHttpError("Task not found", 404, "NOT_FOUND");
      await deleteTask(userId, args.task_id);
      createdId = args.task_id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "routine",
        entityType: "task_deleted",
        entityId: args.task_id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "create_reminder": {
      const args = aiToolSchemas.create_reminder.parse(target.payload);
      const rem = await createReminder(
        userId,
        {
          title: args.title,
          notes: args.notes,
          category: args.category,
          remind_at: args.remind_at,
          rrule_text: args.rrule_text ?? null,
          timezone: args.timezone,
          related_entity_type: args.related_entity_type ?? null,
          related_entity_id: args.related_entity_id ?? null,
        },
        idempotencyKey
      );
      createdId = rem.id;
      undoSnapshot = {
        kind: "delete_entity",
        module: "routine",
        entityType: "reminder",
        entityId: rem.id,
      };
      break;
    }

    case "update_reminder": {
      const args = aiToolSchemas.update_reminder.parse(target.payload);
      const prev = await getReminderById(userId, args.reminder_id);
      if (!prev) throw new AppHttpError("Reminder not found", 404, "NOT_FOUND");
      const { reminder_id, ...patch } = args;
      const updated = await updateReminder(userId, reminder_id, patch);
      createdId = updated.id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "routine",
        entityType: "reminder",
        entityId: updated.id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "delete_reminder": {
      const args = aiToolSchemas.delete_reminder.parse(target.payload);
      const prev = await getReminderById(userId, args.reminder_id);
      if (!prev) throw new AppHttpError("Reminder not found", 404, "NOT_FOUND");
      await deleteReminder(userId, args.reminder_id);
      createdId = args.reminder_id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "routine",
        entityType: "reminder_deleted",
        entityId: args.reminder_id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "create_habit": {
      const args = aiToolSchemas.create_habit.parse(target.payload);
      const habit = await createHabit(userId, args, idempotencyKey);
      createdId = habit.id;
      undoSnapshot = {
        kind: "delete_entity",
        module: "habits",
        entityType: "habit",
        entityId: habit.id,
      };
      break;
    }

    case "update_habit": {
      const args = aiToolSchemas.update_habit.parse(target.payload);
      const prev = await getHabitById(userId, args.habit_id);
      if (!prev) throw new AppHttpError("Habit not found", 404, "NOT_FOUND");
      const { habit_id, ...patch } = args;
      const updated = await updateHabit(userId, habit_id, patch);
      createdId = updated.id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "habits",
        entityType: "habit",
        entityId: updated.id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "delete_habit": {
      const args = aiToolSchemas.delete_habit.parse(target.payload);
      const prev = await getHabitById(userId, args.habit_id);
      if (!prev) throw new AppHttpError("Habit not found", 404, "NOT_FOUND");
      await deleteHabit(userId, args.habit_id);
      createdId = args.habit_id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "habits",
        entityType: "habit_deleted",
        entityId: args.habit_id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "log_habit": {
      const args = aiToolSchemas.log_habit.parse(target.payload);
      const prevLog = await getHabitLogByDate(
        userId,
        args.habit_id,
        args.log_date_local
      );
      const log = await logHabitProgress(
        userId,
        args.habit_id,
        {
          log_date_local: args.log_date_local,
          completed: args.completed,
          numeric_value: args.numeric_value,
          duration_minutes: args.duration_minutes,
          notes: args.notes,
        },
        idempotencyKey
      );
      createdId = log.id;
      undoSnapshot = prevLog
        ? {
            kind: "restore_entity",
            module: "habits",
            entityType: "habit_log",
            entityId: args.habit_id,
            parentId: args.log_date_local,
            previousData: prevLog as unknown as Record<string, unknown>,
          }
        : {
            kind: "delete_entity",
            module: "habits",
            entityType: "habit_log",
            entityId: args.habit_id,
            parentId: args.log_date_local,
          };
      break;
    }

    case "create_goal": {
      const args = aiToolSchemas.create_goal.parse(target.payload);
      const goal = await createGoal(
        userId,
        {
          title: args.title,
          description: args.description,
          category: args.category,
          target_value: args.target_value,
          current_value: args.current_value,
          unit_label: args.unit_label,
          deadline: args.deadline ?? null,
        },
        idempotencyKey
      );
      if (args.milestones?.length) {
        for (let i = 0; i < args.milestones.length; i++) {
          const ms = args.milestones[i]!;
          await addGoalMilestone(
            userId,
            goal.id,
            {
              title: ms.title,
              target_value: ms.target_value,
              sort_order: i,
            },
            `${idempotencyKey}:ms:${i}`
          );
        }
      }
      createdId = goal.id;
      undoSnapshot = {
        kind: "delete_entity",
        module: "goals",
        entityType: "goal",
        entityId: goal.id,
      };
      break;
    }

    case "update_goal": {
      const args = aiToolSchemas.update_goal.parse(target.payload);
      const prev = await getGoalById(userId, args.goal_id);
      if (!prev) throw new AppHttpError("Goal not found", 404, "NOT_FOUND");
      const { goal_id, ...patch } = args;
      const updated = await updateGoalProgress(userId, goal_id, patch);
      createdId = updated.id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "goals",
        entityType: "goal",
        entityId: updated.id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "delete_goal": {
      const args = aiToolSchemas.delete_goal.parse(target.payload);
      const prev = await getGoalById(userId, args.goal_id);
      if (!prev) throw new AppHttpError("Goal not found", 404, "NOT_FOUND");
      const { milestonesByGoal } = await listGoalsWithMilestones(userId);
      const prevMilestones = milestonesByGoal[args.goal_id] ?? [];
      await deleteGoal(userId, args.goal_id);
      createdId = args.goal_id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "goals",
        entityType: "goal_deleted",
        entityId: args.goal_id,
        previousData: { goal: prev, milestones: prevMilestones },
      };
      break;
    }

    case "add_goal_milestone": {
      const args = aiToolSchemas.add_goal_milestone.parse(target.payload);
      const ms = await addGoalMilestone(
        userId,
        args.goal_id,
        {
          title: args.title,
          target_value: args.target_value,
          sort_order: 0,
        },
        idempotencyKey
      );
      createdId = ms.id;
      undoSnapshot = {
        kind: "delete_entity",
        module: "goals",
        entityType: "goal_milestone",
        entityId: ms.id,
        parentId: args.goal_id,
      };
      break;
    }

    case "toggle_goal_milestone": {
      const args = aiToolSchemas.toggle_goal_milestone.parse(target.payload);
      const prev = await getGoalMilestoneById(
        userId,
        args.goal_id,
        args.milestone_id
      );
      if (!prev) {
        throw new AppHttpError("Milestone not found", 404, "NOT_FOUND");
      }
      const updated = await toggleGoalMilestone(
        userId,
        args.goal_id,
        args.milestone_id,
        args.is_completed
      );
      createdId = updated.id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "goals",
        entityType: "goal_milestone",
        entityId: updated.id,
        parentId: args.goal_id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "create_wallet": {
      const args = aiToolSchemas.create_wallet.parse(target.payload);
      const wallet = await createWallet(userId, args, idempotencyKey);
      createdId = wallet.id;
      undoSnapshot = {
        kind: "delete_entity",
        module: "finance",
        entityType: "wallet",
        entityId: wallet.id,
      };
      break;
    }

    case "create_budget": {
      const args = aiToolSchemas.create_budget.parse(target.payload);
      const budget = await createBudget(userId, args, idempotencyKey);
      createdId = budget.id;
      undoSnapshot = {
        kind: "delete_entity",
        module: "finance",
        entityType: "budget",
        entityId: budget.id,
      };
      break;
    }

    case "update_budget": {
      const args = aiToolSchemas.update_budget.parse(target.payload);
      const prev = await getBudgetById(userId, args.budget_id);
      if (!prev) throw new AppHttpError("Budget not found", 404, "NOT_FOUND");
      const { budget_id, ...patch } = args;
      const updated = await updateBudget(userId, budget_id, patch);
      createdId = updated.id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "finance",
        entityType: "budget",
        entityId: updated.id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "delete_budget": {
      const args = aiToolSchemas.delete_budget.parse(target.payload);
      const prev = await getBudgetById(userId, args.budget_id);
      if (!prev) throw new AppHttpError("Budget not found", 404, "NOT_FOUND");
      await deleteBudget(userId, args.budget_id);
      createdId = args.budget_id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "finance",
        entityType: "budget_deleted",
        entityId: args.budget_id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "create_transaction": {
      const args = aiToolSchemas.create_transaction.parse(target.payload);
      const { transaction } = await createTransaction(
        userId,
        {
          wallet_id: args.wallet_id ?? null,
          destination_wallet_id: args.destination_wallet_id ?? null,
          budget_id: args.budget_id ?? null,
          type: args.type,
          status: args.status,
          amount_minor: args.amount_minor,
          currency: args.currency,
          category_name: args.category_name,
          payment_method: args.payment_method,
          merchant_or_title: args.merchant_or_title,
          notes: args.notes,
          occurred_at: args.occurred_at,
          source_module: "ai",
        },
        idempotencyKey
      );
      createdId = transaction.id;
      undoSnapshot = {
        kind: "delete_entity",
        module: "finance",
        entityType: "transaction",
        entityId: transaction.id,
      };
      break;
    }

    case "update_transaction": {
      const args = aiToolSchemas.update_transaction.parse(target.payload);
      const prev = await getTransactionById(userId, args.transaction_id);
      if (!prev) {
        throw new AppHttpError("Transaction not found", 404, "NOT_FOUND");
      }
      const { transaction_id, ...patch } = args;
      const updated = await updateTransaction(userId, transaction_id, patch);
      createdId = updated.id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "finance",
        entityType: "transaction",
        entityId: updated.id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "delete_transaction": {
      const args = aiToolSchemas.delete_transaction.parse(target.payload);
      const prev = await getTransactionById(userId, args.transaction_id);
      if (!prev) {
        throw new AppHttpError("Transaction not found", 404, "NOT_FOUND");
      }
      await deleteTransaction(userId, args.transaction_id);
      createdId = args.transaction_id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "finance",
        entityType: "transaction_deleted",
        entityId: args.transaction_id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "create_recurring_transaction": {
      const args = aiToolSchemas.create_recurring_transaction.parse(
        target.payload
      );
      const rec = await createRecurringTransaction(
        userId,
        args,
        idempotencyKey
      );
      createdId = rec.id;
      undoSnapshot = {
        kind: "delete_entity",
        module: "finance",
        entityType: "recurring_transaction",
        entityId: rec.id,
      };
      break;
    }

    case "update_recurring_transaction": {
      const args = aiToolSchemas.update_recurring_transaction.parse(
        target.payload
      );
      const prev = await getRecurringTransactionById(userId, args.recurring_id);
      if (!prev) {
        throw new AppHttpError("Recurring rule not found", 404, "NOT_FOUND");
      }
      const { recurring_id, ...patch } = args;
      const updated = await updateRecurringTransaction(
        userId,
        recurring_id,
        patch
      );
      createdId = updated.id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "finance",
        entityType: "recurring_transaction",
        entityId: updated.id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "delete_recurring_transaction": {
      const args = aiToolSchemas.delete_recurring_transaction.parse(
        target.payload
      );
      const prev = await getRecurringTransactionById(userId, args.recurring_id);
      if (!prev) {
        throw new AppHttpError("Recurring rule not found", 404, "NOT_FOUND");
      }
      await deleteRecurringTransaction(userId, args.recurring_id);
      createdId = args.recurring_id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "finance",
        entityType: "recurring_transaction_deleted",
        entityId: args.recurring_id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "create_product": {
      const args = aiToolSchemas.create_product.parse(target.payload);
      const prod = await createProduct(userId, args, idempotencyKey);
      createdId = prod.id;
      undoSnapshot = {
        kind: "delete_entity",
        module: "ration",
        entityType: "product",
        entityId: prod.id,
      };
      break;
    }

    case "update_product": {
      const args = aiToolSchemas.update_product.parse(target.payload);
      const prev = await getProductById(userId, args.product_id);
      if (!prev) throw new AppHttpError("Product not found", 404, "NOT_FOUND");
      const { product_id, ...patch } = args;
      const updated = await updateProduct(userId, product_id, patch);
      createdId = updated.id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "ration",
        entityType: "product",
        entityId: updated.id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "delete_product": {
      const args = aiToolSchemas.delete_product.parse(target.payload);
      const prev = await getProductById(userId, args.product_id);
      if (!prev) throw new AppHttpError("Product not found", 404, "NOT_FOUND");
      await deleteProduct(userId, args.product_id);
      createdId = args.product_id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "ration",
        entityType: "product_deleted",
        entityId: args.product_id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "record_product_price": {
      const args = aiToolSchemas.record_product_price.parse(target.payload);
      const price = await recordProductPrice(userId, args.product_id, {
        unit_price_minor: args.unit_price_minor,
        unit: args.unit,
        quantity_basis: args.quantity_basis,
        store_name: args.store_name,
      });
      createdId = price.id;
      break;
    }

    case "create_shopping_list": {
      const args = aiToolSchemas.create_shopping_list.parse(target.payload);
      const list = await createShoppingList(
        userId,
        {
          title: args.title,
          list_type: args.list_type,
          is_template: args.is_template,
          target_budget_id: args.target_budget_id ?? null,
          target_wallet_id: args.target_wallet_id ?? null,
        },
        idempotencyKey
      );
      for (let i = 0; i < args.items.length; i++) {
        const item = args.items[i]!;
        await addShoppingListItem(
          userId,
          list.id,
          {
            item_name: item.item_name,
            category: item.category,
            quantity: item.quantity,
            unit: item.unit,
            estimated_unit_price_minor: item.estimated_unit_price_minor,
            notes: "Added via AI assistant",
          },
          `${idempotencyKey}:item:${i}`
        );
      }
      createdId = list.id;
      undoSnapshot = {
        kind: "delete_entity",
        module: "ration",
        entityType: "shopping_list",
        entityId: list.id,
      };
      break;
    }

    case "add_shopping_list_items": {
      const args = aiToolSchemas.add_shopping_list_items.parse(target.payload);
      const extraIds: Array<{
        entityType: string;
        entityId: string;
        parentId?: string;
      }> = [];
      for (let i = 0; i < args.items.length; i++) {
        const item = args.items[i]!;
        const added = await addShoppingListItem(
          userId,
          args.list_id,
          {
            item_name: item.item_name,
            category: item.category,
            quantity: item.quantity,
            unit: item.unit,
            estimated_unit_price_minor: item.estimated_unit_price_minor,
            notes: "Added via AI assistant",
          },
          `${idempotencyKey}:item:${i}`
        );
        extraIds.push({
          entityType: "shopping_list_item",
          entityId: added.id,
          parentId: args.list_id,
        });
      }
      createdId = extraIds[0]?.entityId;
      undoSnapshot = {
        kind: "delete_entity",
        module: "ration",
        entityType: "shopping_list_items_batch",
        entityId: args.list_id,
        extraCreatedIds: extraIds,
      };
      break;
    }

    case "update_shopping_list_item": {
      const args = aiToolSchemas.update_shopping_list_item.parse(
        target.payload
      );
      const prev = await getShoppingListItemById(
        userId,
        args.list_id,
        args.item_id
      );
      if (!prev) throw new AppHttpError("Item not found", 404, "NOT_FOUND");
      const updated = await updateShoppingListItem(userId, args.list_id, {
        itemId: args.item_id,
        status: args.status,
        quantity: args.quantity,
        estimated_unit_price_minor: args.estimated_unit_price_minor,
      });
      createdId = updated.id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "ration",
        entityType: "shopping_list_item",
        entityId: updated.id,
        parentId: args.list_id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "delete_shopping_list_item": {
      const args = aiToolSchemas.delete_shopping_list_item.parse(
        target.payload
      );
      const prev = await getShoppingListItemById(
        userId,
        args.list_id,
        args.item_id
      );
      if (!prev) throw new AppHttpError("Item not found", 404, "NOT_FOUND");
      await deleteShoppingListItem(userId, args.list_id, args.item_id);
      createdId = args.item_id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "ration",
        entityType: "shopping_list_item_deleted",
        entityId: args.item_id,
        parentId: args.list_id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "delete_shopping_list": {
      const args = aiToolSchemas.delete_shopping_list.parse(target.payload);
      const detail = await getShoppingListDetail(userId, args.list_id);
      if (!detail) {
        throw new AppHttpError("Shopping list not found", 404, "NOT_FOUND");
      }
      await deleteShoppingList(userId, args.list_id);
      createdId = args.list_id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "ration",
        entityType: "shopping_list_deleted",
        entityId: args.list_id,
        previousData: detail as unknown as Record<string, unknown>,
      };
      break;
    }

    case "confirm_shopping_list_purchase": {
      const args = aiToolSchemas.confirm_shopping_list_purchase.parse(
        target.payload
      );
      const result = await confirmShoppingListPurchase(
        userId,
        args.list_id,
        {
          actual_total_minor: args.actual_total_minor,
          wallet_id: args.wallet_id ?? null,
          budget_id: args.budget_id ?? null,
          currency: args.currency,
        },
        idempotencyKey
      );
      createdId = result.transaction.id;
      break;
    }

    case "create_food_item": {
      const args = aiToolSchemas.create_food_item.parse(target.payload);
      const food = await createFoodItem(userId, args, idempotencyKey);
      createdId = food.id;
      undoSnapshot = {
        kind: "delete_entity",
        module: "nutrition",
        entityType: "food_item",
        entityId: food.id,
      };
      break;
    }

    case "update_food_item": {
      const args = aiToolSchemas.update_food_item.parse(target.payload);
      const prev = await getFoodItemById(userId, args.food_id);
      if (!prev) {
        throw new AppHttpError("Food item not found", 404, "NOT_FOUND");
      }
      const { food_id, ...patch } = args;
      const updated = await updateFoodItem(userId, food_id, patch);
      createdId = updated.id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "nutrition",
        entityType: "food_item",
        entityId: updated.id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "delete_food_item": {
      const args = aiToolSchemas.delete_food_item.parse(target.payload);
      const prev = await getFoodItemById(userId, args.food_id);
      if (!prev) {
        throw new AppHttpError("Food item not found", 404, "NOT_FOUND");
      }
      await deleteFoodItem(userId, args.food_id);
      createdId = args.food_id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "nutrition",
        entityType: "food_item_deleted",
        entityId: args.food_id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "create_meal": {
      const args = aiToolSchemas.create_meal.parse(target.payload);
      const meal = await createMeal(
        userId,
        {
          title: args.title,
          meal_slot: args.meal_slot,
          planned_date_local: args.planned_date_local,
          notes: args.notes,
          ingredients_json: args.ingredients_json,
        },
        idempotencyKey
      );
      const extraIds: Array<{
        entityType: string;
        entityId: string;
        parentId?: string;
      }> = [];
      if (args.push_to_shopping_list && meal.ingredients_json.length > 0) {
        const pushed = await pushMealIngredientsToShoppingList(userId, {
          meal_id: meal.id,
          shopping_list_id: args.shopping_list_id,
        });
        if (!args.shopping_list_id) {
          extraIds.push({
            entityType: "shopping_list",
            entityId: pushed.shoppingListId,
          });
        }
        modulesToEnable.push("ration");
      }
      createdId = meal.id;
      undoSnapshot = {
        kind: "delete_entity",
        module: "nutrition",
        entityType: "meal",
        entityId: meal.id,
        ...(extraIds.length ? { extraCreatedIds: extraIds } : {}),
      };
      break;
    }

    case "update_meal": {
      const args = aiToolSchemas.update_meal.parse(target.payload);
      const prev = await getMealById(userId, args.meal_id);
      if (!prev) throw new AppHttpError("Meal not found", 404, "NOT_FOUND");
      const { meal_id, ...patch } = args;
      const updated = await updateMeal(userId, meal_id, patch);
      createdId = updated.id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "nutrition",
        entityType: "meal",
        entityId: updated.id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "delete_meal": {
      const args = aiToolSchemas.delete_meal.parse(target.payload);
      const prev = await getMealById(userId, args.meal_id);
      if (!prev) throw new AppHttpError("Meal not found", 404, "NOT_FOUND");
      await deleteMeal(userId, args.meal_id);
      createdId = args.meal_id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "nutrition",
        entityType: "meal_deleted",
        entityId: args.meal_id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "log_meal_entry": {
      const args = aiToolSchemas.log_meal_entry.parse(target.payload);
      const entry = await createMealEntry(userId, args, idempotencyKey);
      createdId = entry.id;
      undoSnapshot = {
        kind: "delete_entity",
        module: "nutrition",
        entityType: "meal_entry",
        entityId: entry.id,
      };
      break;
    }

    case "update_meal_entry": {
      const args = aiToolSchemas.update_meal_entry.parse(target.payload);
      const prev = await getMealEntryById(userId, args.entry_id);
      if (!prev) {
        throw new AppHttpError("Meal entry not found", 404, "NOT_FOUND");
      }
      const { entry_id, ...patch } = args;
      const updated = await updateMealEntry(userId, entry_id, patch);
      createdId = updated.id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "nutrition",
        entityType: "meal_entry",
        entityId: updated.id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "delete_meal_entry": {
      const args = aiToolSchemas.delete_meal_entry.parse(target.payload);
      const prev = await getMealEntryById(userId, args.entry_id);
      if (!prev) {
        throw new AppHttpError("Meal entry not found", 404, "NOT_FOUND");
      }
      await deleteMealEntry(userId, args.entry_id);
      createdId = args.entry_id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "nutrition",
        entityType: "meal_entry_deleted",
        entityId: args.entry_id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "update_nutrition_goals": {
      const args = aiToolSchemas.update_nutrition_goals.parse(target.payload);
      const prev = await getNutritionGoals(userId);
      const next = await saveNutritionGoals(userId, args);
      createdId = next.id;
      undoSnapshot = {
        kind: "restore_entity",
        module: "nutrition",
        entityType: "nutrition_goals",
        entityId: next.id,
        previousData: prev as unknown as Record<string, unknown>,
      };
      break;
    }

    case "push_meal_to_shopping_list": {
      const args = aiToolSchemas.push_meal_to_shopping_list.parse(
        target.payload
      );
      const pushed = await pushMealIngredientsToShoppingList(userId, args);
      modulesToEnable.push("ration");
      createdId = pushed.shoppingListId;
      if (!args.shopping_list_id) {
        undoSnapshot = {
          kind: "delete_entity",
          module: "ration",
          entityType: "shopping_list",
          entityId: pushed.shoppingListId,
        };
      }
      break;
    }
  }

  const autoEnabledModules = await ensureModulesEnabled(
    userId,
    modulesToEnable
  );

  await recordAuditLog({
    userId,
    action: `ai.confirmed_${target.toolName}`,
    entityType: target.toolName,
    entityId: createdId ?? null,
  });

  return { createdId, undoSnapshot, autoEnabledModules };
}

async function undoSingleAiMutation(
  userId: string,
  action: PendingConfirmationAction
): Promise<PendingConfirmationAction> {
  if (action.status !== "confirmed" || !action.undoSnapshot) {
    return action;
  }

  const snap = action.undoSnapshot;

  if (snap.kind === "restore_preferences" && snap.previousData) {
    const prev = snap.previousData as unknown as UserPreferencesRow;
    await patchUserSchedulePreferences(userId, {
      currency: prev.currency,
      timezone: prev.timezone,
      wake_time_local: prev.wake_time_local,
      sleep_time_local: prev.sleep_time_local,
      monthly_budget_target_minor: prev.monthly_budget_target_minor,
      enabled_modules: prev.enabled_modules,
    });
  } else if (
    snap.kind === "restore_notification_preferences" &&
    snap.previousData
  ) {
    const prev = snap.previousData as unknown as NotificationPreferencesRow;
    await saveNotificationPreferences(userId, {
      push_enabled: prev.push_enabled,
      in_app_enabled: prev.in_app_enabled,
      quiet_hours_enabled: prev.quiet_hours_enabled,
      quiet_start_local: prev.quiet_start_local,
      quiet_end_local: prev.quiet_end_local,
      timezone: prev.timezone,
      daily_summary_enabled: prev.daily_summary_enabled,
      daily_summary_time_local: prev.daily_summary_time_local,
      category_settings: prev.category_settings,
    });
  } else if (snap.kind === "delete_entity") {
    if (snap.extraCreatedIds?.length) {
      for (const extra of snap.extraCreatedIds) {
        if (extra.entityType === "shopping_list_item" && extra.parentId) {
          await deleteShoppingListItem(
            userId,
            extra.parentId,
            extra.entityId
          ).catch(() => {});
        } else if (extra.entityType === "shopping_list") {
          await deleteShoppingList(userId, extra.entityId).catch(() => {});
        }
      }
    }

    switch (snap.entityType) {
      case "routine":
        await deleteRoutine(userId, snap.entityId);
        break;
      case "routine_step":
        if (snap.parentId) {
          await deleteRoutineItem(userId, snap.parentId, snap.entityId);
        }
        break;
      case "task":
        await deleteTask(userId, snap.entityId);
        break;
      case "reminder":
        await deleteReminder(userId, snap.entityId);
        break;
      case "habit":
        await deleteHabit(userId, snap.entityId);
        break;
      case "habit_log":
        if (snap.parentId) {
          await deleteHabitLog(userId, snap.entityId, snap.parentId);
        }
        break;
      case "goal":
        await deleteGoal(userId, snap.entityId);
        break;
      case "goal_milestone":
        if (snap.parentId) {
          await deleteGoalMilestone(userId, snap.parentId, snap.entityId);
        }
        break;
      case "wallet":
        await deleteWallet(userId, snap.entityId);
        break;
      case "budget":
        await deleteBudget(userId, snap.entityId);
        break;
      case "transaction":
        await deleteTransaction(userId, snap.entityId);
        break;
      case "recurring_transaction":
        await deleteRecurringTransaction(userId, snap.entityId);
        break;
      case "product":
        await deleteProduct(userId, snap.entityId);
        break;
      case "shopping_list":
        await deleteShoppingList(userId, snap.entityId);
        break;
      case "food_item":
        await deleteFoodItem(userId, snap.entityId);
        break;
      case "meal":
        await deleteMeal(userId, snap.entityId);
        break;
      case "meal_entry":
        await deleteMealEntry(userId, snap.entityId);
        break;
    }
  } else if (snap.kind === "restore_entity" && snap.previousData) {
    switch (snap.entityType) {
      case "routine": {
        const prev = snap.previousData as unknown as RoutineRow;
        await updateRoutine(userId, snap.entityId, {
          title: prev.title,
          description: prev.description,
          is_paused: prev.is_paused,
          rrule_text: prev.rrule_text,
          timezone: prev.timezone,
          start_time_local: prev.start_time_local,
        });
        break;
      }
      case "routine_deleted": {
        const prev = snap.previousData as unknown as {
          routine: RoutineRow;
          steps: RoutineItemRow[];
        };
        const restored = await createRoutine(userId, {
          title: prev.routine.title,
          description: prev.routine.description,
          is_template: prev.routine.is_template,
          is_paused: prev.routine.is_paused,
          rrule_text: prev.routine.rrule_text,
          timezone: prev.routine.timezone,
          start_time_local: prev.routine.start_time_local,
          sort_order: prev.routine.sort_order,
        });
        for (const s of prev.steps) {
          await addRoutineItem(userId, restored.id, {
            title: s.title,
            duration_minutes: s.duration_minutes,
            time_offset_minutes: s.time_offset_minutes,
            sort_order: s.sort_order,
            notes: s.notes,
          });
        }
        break;
      }
      case "routine_step": {
        const prev = snap.previousData as unknown as RoutineItemRow;
        if (snap.parentId) {
          await updateRoutineItem(userId, snap.parentId, snap.entityId, {
            title: prev.title,
            duration_minutes: prev.duration_minutes,
            time_offset_minutes: prev.time_offset_minutes,
            sort_order: prev.sort_order,
            notes: prev.notes,
            last_completed_date_local: prev.last_completed_date_local,
          });
        }
        break;
      }
      case "routine_step_deleted": {
        const prev = snap.previousData as unknown as RoutineItemRow;
        if (snap.parentId) {
          await addRoutineItem(userId, snap.parentId, {
            title: prev.title,
            duration_minutes: prev.duration_minutes,
            time_offset_minutes: prev.time_offset_minutes,
            sort_order: prev.sort_order,
            notes: prev.notes,
          });
        }
        break;
      }
      case "task": {
        const prev = snap.previousData as unknown as TaskRow;
        await updateTask(userId, snap.entityId, {
          title: prev.title,
          notes: prev.notes,
          category: prev.category,
          priority: prev.priority,
          status: prev.status,
          due_at: prev.due_at,
          start_at: prev.start_at,
          end_at: prev.end_at,
          estimated_minutes: prev.estimated_minutes,
          rrule_text: prev.rrule_text,
          color_tag: prev.color_tag ?? null,
          completed_at: prev.completed_at,
        });
        break;
      }
      case "task_deleted": {
        const prev = snap.previousData as unknown as TaskRow;
        await createTask(userId, {
          title: prev.title,
          notes: prev.notes,
          category: prev.category,
          priority: prev.priority,
          status: prev.status,
          due_at: prev.due_at,
          start_at: prev.start_at,
          end_at: prev.end_at,
          estimated_minutes: prev.estimated_minutes,
          rrule_text: prev.rrule_text,
          timezone: prev.timezone,
          color_tag: prev.color_tag ?? null,
          checklist: prev.checklist,
        });
        break;
      }
      case "reminder": {
        const prev = snap.previousData as unknown as ReminderRow;
        await updateReminder(userId, snap.entityId, {
          title: prev.title,
          notes: prev.notes,
          category: prev.category,
          remind_at: prev.remind_at,
          rrule_text: prev.rrule_text,
          status: prev.status,
        });
        break;
      }
      case "reminder_deleted": {
        const prev = snap.previousData as unknown as ReminderRow;
        await createReminder(userId, {
          title: prev.title,
          notes: prev.notes,
          category: prev.category,
          remind_at: prev.remind_at,
          rrule_text: prev.rrule_text,
          timezone: prev.timezone,
        });
        break;
      }
      case "habit": {
        const prev = snap.previousData as unknown as HabitRow;
        await updateHabit(userId, snap.entityId, {
          title: prev.title,
          description: prev.description,
          tracking_type: prev.tracking_type,
          target_value: prev.target_value,
          unit_label: prev.unit_label,
          rrule_text: prev.rrule_text,
          is_archived: prev.is_archived,
        });
        break;
      }
      case "habit_deleted": {
        const prev = snap.previousData as unknown as HabitRow;
        await createHabit(userId, {
          title: prev.title,
          description: prev.description,
          tracking_type: prev.tracking_type,
          target_value: prev.target_value,
          unit_label: prev.unit_label,
          rrule_text: prev.rrule_text,
          timezone: prev.timezone,
        });
        break;
      }
      case "habit_log": {
        const prev = snap.previousData as unknown as HabitLogRow;
        await logHabitProgress(userId, snap.entityId, {
          log_date_local: prev.log_date_local,
          completed: prev.completed,
          numeric_value: prev.numeric_value,
          duration_minutes: prev.duration_minutes,
          notes: prev.notes,
        });
        break;
      }
      case "goal": {
        const prev = snap.previousData as unknown as GoalRow;
        await updateGoalProgress(userId, snap.entityId, {
          title: prev.title,
          description: prev.description,
          category: prev.category,
          target_value: prev.target_value,
          current_value: prev.current_value,
          unit_label: prev.unit_label,
          deadline: prev.deadline,
          status: prev.status,
        });
        break;
      }
      case "goal_deleted": {
        const prev = snap.previousData as unknown as {
          goal: GoalRow;
          milestones: GoalMilestoneRow[];
        };
        const restored = await createGoal(userId, {
          title: prev.goal.title,
          description: prev.goal.description,
          category: prev.goal.category,
          target_value: prev.goal.target_value,
          current_value: prev.goal.current_value,
          unit_label: prev.goal.unit_label,
          deadline: prev.goal.deadline,
        });
        for (const m of prev.milestones) {
          const added = await addGoalMilestone(userId, restored.id, {
            title: m.title,
            target_value: m.target_value,
            sort_order: m.sort_order,
          });
          if (m.is_completed) {
            await toggleGoalMilestone(userId, restored.id, added.id, true);
          }
        }
        break;
      }
      case "goal_milestone": {
        const prev = snap.previousData as unknown as GoalMilestoneRow;
        if (snap.parentId) {
          await toggleGoalMilestone(
            userId,
            snap.parentId,
            snap.entityId,
            prev.is_completed
          );
        }
        break;
      }
      case "budget": {
        const prev = snap.previousData as unknown as BudgetRow;
        await updateBudget(userId, snap.entityId, {
          name: prev.name,
          period_type: prev.period_type,
          period_start: prev.period_start,
          period_end: prev.period_end,
          total_limit_minor: prev.total_limit_minor,
          currency: prev.currency,
          alert_threshold_pct: prev.alert_threshold_pct,
        });
        break;
      }
      case "budget_deleted": {
        const prev = snap.previousData as unknown as BudgetRow;
        await createBudget(userId, {
          name: prev.name,
          period_type: prev.period_type,
          period_start: prev.period_start,
          period_end: prev.period_end,
          total_limit_minor: prev.total_limit_minor,
          currency: prev.currency,
          alert_threshold_pct: prev.alert_threshold_pct,
        });
        break;
      }
      case "transaction": {
        const prev = snap.previousData as unknown as TransactionRow;
        await updateTransaction(userId, snap.entityId, {
          wallet_id: prev.wallet_id,
          destination_wallet_id: prev.destination_wallet_id ?? null,
          budget_id: prev.budget_id,
          type: prev.type,
          status: prev.status,
          amount_minor: prev.amount_minor,
          currency: prev.currency,
          category_name: prev.category_name,
          payment_method: prev.payment_method,
          merchant_or_title: prev.merchant_or_title,
          notes: prev.notes,
          receipt_path: prev.receipt_path ?? null,
          occurred_at: prev.occurred_at,
        });
        break;
      }
      case "transaction_deleted": {
        const prev = snap.previousData as unknown as TransactionRow;
        await createTransaction(userId, {
          wallet_id: prev.wallet_id,
          destination_wallet_id: prev.destination_wallet_id ?? null,
          budget_id: prev.budget_id,
          type: prev.type,
          status: prev.status,
          amount_minor: prev.amount_minor,
          currency: prev.currency,
          category_name: prev.category_name,
          payment_method: prev.payment_method,
          merchant_or_title: prev.merchant_or_title,
          notes: prev.notes,
          source_module: prev.source_module,
          source_id: prev.source_id ?? null,
          receipt_path: prev.receipt_path ?? null,
          occurred_at: prev.occurred_at,
        });
        break;
      }
      case "recurring_transaction": {
        const prev = snap.previousData as unknown as RecurringTransactionRow;
        await updateRecurringTransaction(userId, snap.entityId, {
          title: prev.title,
          amount_minor: prev.amount_minor,
          category_name: prev.category_name,
          rrule_text: prev.rrule_text,
          next_run_at: prev.next_run_at,
          is_active: prev.is_active,
        });
        break;
      }
      case "recurring_transaction_deleted": {
        const prev = snap.previousData as unknown as RecurringTransactionRow;
        await createRecurringTransaction(userId, {
          wallet_id: prev.wallet_id,
          budget_id: prev.budget_id,
          type: prev.type,
          amount_minor: prev.amount_minor,
          currency: prev.currency,
          title: prev.title,
          category_name: prev.category_name,
          rrule_text: prev.rrule_text,
          timezone: prev.timezone,
          next_run_at: prev.next_run_at,
        });
        break;
      }
      case "product": {
        const prev = snap.previousData as unknown as ProductRow;
        await updateProduct(userId, snap.entityId, {
          name: prev.name,
          category: prev.category,
          default_unit: prev.default_unit,
          default_quantity: prev.default_quantity,
          is_frequent: prev.is_frequent,
          notes: prev.notes,
        });
        break;
      }
      case "product_deleted": {
        const prev = snap.previousData as unknown as ProductRow;
        await createProduct(userId, {
          name: prev.name,
          category: prev.category,
          default_unit: prev.default_unit,
          custom_unit_label: prev.custom_unit_label,
          default_quantity: prev.default_quantity,
          is_frequent: prev.is_frequent,
          notes: prev.notes,
        });
        break;
      }
      case "shopping_list_item": {
        const prev = snap.previousData as unknown as ShoppingListItemRow;
        if (snap.parentId) {
          await updateShoppingListItem(userId, snap.parentId, {
            itemId: snap.entityId,
            status: prev.status,
            quantity: prev.quantity,
            estimated_unit_price_minor: prev.estimated_unit_price_minor,
          });
        }
        break;
      }
      case "shopping_list_item_deleted": {
        const prev = snap.previousData as unknown as ShoppingListItemRow;
        if (snap.parentId) {
          await addShoppingListItem(userId, snap.parentId, {
            product_id: prev.product_id,
            item_name: prev.item_name,
            category: prev.category,
            quantity: prev.quantity,
            unit: prev.unit,
            estimated_unit_price_minor: prev.estimated_unit_price_minor,
            notes: prev.notes,
          });
        }
        break;
      }
      case "shopping_list_deleted": {
        const prev = snap.previousData as unknown as {
          list: ShoppingListRow;
          items: ShoppingListItemRow[];
        };
        const restored = await createShoppingList(userId, {
          title: prev.list.title,
          list_type: prev.list.list_type,
          is_template: prev.list.is_template,
          target_budget_id: prev.list.target_budget_id,
          target_wallet_id: prev.list.target_wallet_id,
        });
        for (const it of prev.items) {
          await addShoppingListItem(userId, restored.id, {
            product_id: it.product_id,
            item_name: it.item_name,
            category: it.category,
            quantity: it.quantity,
            unit: it.unit,
            estimated_unit_price_minor: it.estimated_unit_price_minor,
            notes: it.notes,
          });
        }
        break;
      }
      case "food_item": {
        const prev = snap.previousData as unknown as FoodItemRow;
        await updateFoodItem(userId, snap.entityId, {
          name: prev.name,
          serving_size: prev.serving_size,
          serving_unit: prev.serving_unit,
          calories: prev.calories,
          protein_g: prev.protein_g,
          carbs_g: prev.carbs_g,
          fat_g: prev.fat_g,
          is_estimated: prev.is_estimated,
          source_note: prev.source_note,
        });
        break;
      }
      case "food_item_deleted": {
        const prev = snap.previousData as unknown as FoodItemRow;
        await createFoodItem(userId, {
          name: prev.name,
          serving_size: prev.serving_size,
          serving_unit: prev.serving_unit,
          calories: prev.calories,
          protein_g: prev.protein_g,
          carbs_g: prev.carbs_g,
          fat_g: prev.fat_g,
          is_estimated: prev.is_estimated,
          source_note: prev.source_note,
        });
        break;
      }
      case "meal": {
        const prev = snap.previousData as unknown as MealRow;
        await updateMeal(userId, snap.entityId, {
          title: prev.title,
          meal_slot: prev.meal_slot,
          planned_date_local: prev.planned_date_local,
          notes: prev.notes,
          ingredients_json: prev.ingredients_json,
        });
        break;
      }
      case "meal_deleted": {
        const prev = snap.previousData as unknown as MealRow;
        await createMeal(userId, {
          title: prev.title,
          meal_slot: prev.meal_slot,
          planned_date_local: prev.planned_date_local,
          notes: prev.notes,
          ingredients_json: prev.ingredients_json,
        });
        break;
      }
      case "meal_entry": {
        const prev = snap.previousData as unknown as MealEntryRow;
        await updateMealEntry(userId, snap.entityId, {
          food_name: prev.food_name,
          meal_slot: prev.meal_slot,
          servings: prev.servings,
          calories: prev.calories,
          protein_g: prev.protein_g,
          carbs_g: prev.carbs_g,
          fat_g: prev.fat_g,
          is_estimated: prev.is_estimated,
          logged_at: prev.logged_at,
        });
        break;
      }
      case "meal_entry_deleted": {
        const prev = snap.previousData as unknown as MealEntryRow;
        await createMealEntry(userId, {
          food_item_id: prev.food_item_id,
          meal_id: prev.meal_id,
          food_name: prev.food_name,
          meal_slot: prev.meal_slot,
          servings: prev.servings,
          calories: prev.calories,
          protein_g: prev.protein_g,
          carbs_g: prev.carbs_g,
          fat_g: prev.fat_g,
          is_estimated: prev.is_estimated,
          logged_at: prev.logged_at,
        });
        break;
      }
      case "nutrition_goals": {
        const prev = snap.previousData as unknown as NutritionGoalsRow;
        await saveNutritionGoals(userId, {
          daily_calories: prev.daily_calories,
          daily_protein_g: prev.daily_protein_g,
          daily_carbs_g: prev.daily_carbs_g,
          daily_fat_g: prev.daily_fat_g,
        });
        break;
      }
    }
  }

  await recordAuditLog({
    userId,
    action: `ai.reverted_${action.toolName}`,
    entityType: action.toolName,
    entityId: snap.entityId,
  });

  return {
    ...action,
    status: "reverted",
  };
}

// ============================================================================
// Assistant Turn Orchestration (BYOK -> Server Env -> Built-In Local Parser)
// ============================================================================

function redactProviderSecrets(message: string): string {
  return message
    .replace(/AIza[0-9A-Za-z\-_]{10,}/g, "[REDACTED_KEY]")
    .replace(/sk-[0-9A-Za-z\-_]{10,}/g, "[REDACTED_KEY]")
    .replace(/Bearer\s+[0-9A-Za-z\-_.]{10,}/gi, "Bearer [REDACTED]");
}

function getProviderErrorStatus(err: unknown): number | null {
  if (!err || typeof err !== "object") return null;
  const obj = err as {
    statusCode?: number;
    status?: number;
    lastError?: { statusCode?: number; status?: number };
    cause?: { statusCode?: number; status?: number };
  };
  return (
    obj.statusCode ??
    obj.status ??
    obj.lastError?.statusCode ??
    obj.lastError?.status ??
    obj.cause?.statusCode ??
    obj.cause?.status ??
    null
  );
}

function getProviderErrorRawMessage(err: unknown): string {
  if (!err) return "";
  if (typeof err === "string") return err;
  if (err instanceof Error) {
    const obj = err as Error & {
      responseBody?: string;
      lastError?: { message?: string; responseBody?: string };
      cause?: unknown;
    };
    const parts = [
      obj.message,
      obj.lastError?.message,
      obj.responseBody,
      obj.lastError?.responseBody,
      obj.cause instanceof Error ? obj.cause.message : "",
    ].filter(Boolean);
    return parts.join(" | ");
  }
  return "";
}

export function isModelUnavailableError(err: unknown): boolean {
  const status = getProviderErrorStatus(err);
  const msg = getProviderErrorRawMessage(err).toLowerCase();
  return (
    status === 404 ||
    /not found|is not supported for generatecontent|deprecated|retired|does not exist|no longer available|unknown model|invalid model/i.test(
      msg
    )
  );
}

export function isTransientProviderError(err: unknown): boolean {
  const status = getProviderErrorStatus(err);
  const msg = getProviderErrorRawMessage(err).toLowerCase();
  return (
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    status === 529 ||
    (err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError")) ||
    /high demand|overloaded|temporarily unavailable|try again later|timed out|timeout|aborted|fetch failed|econnreset/i.test(
      msg
    )
  );
}

export function formatSafeProviderError(
  err: unknown,
  provider: AiProviderName,
  modelId: string
): string {
  const status = getProviderErrorStatus(err);
  const raw = redactProviderSecrets(getProviderErrorRawMessage(err));
  const lower = raw.toLowerCase();

  if (isModelUnavailableError(err)) {
    const suggested =
      LEGACY_MODEL_FALLBACKS[modelId] ??
      PROVIDER_MODEL_CATALOG[provider].defaultModel;
    return `Model "${modelId}" is unavailable or deprecated on ${provider.toUpperCase()}. Switch to "${suggested}" (or another active model) in Settings -> AI Provider Config.`;
  }

  if (
    status === 401 ||
    status === 403 ||
    /api[ _]?key|unauthorized|permission_denied|invalid authentication/i.test(
      lower
    )
  ) {
    return `${provider.toUpperCase()} rejected your API key (HTTP ${status ?? 401}). Verify or rotate your key in Settings -> AI Provider Config.`;
  }

  if (
    (err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError")) ||
    /timed out|timeout|aborted/i.test(lower)
  ) {
    return `${provider.toUpperCase()} (${modelId}) timed out before responding. Please retry or switch to another active model in Settings -> AI Provider Config.`;
  }

  if (
    status === 503 ||
    status === 529 ||
    /high demand|overloaded|temporarily unavailable/i.test(lower)
  ) {
    return `${provider.toUpperCase()} (${modelId}) is temporarily experiencing high demand. Please retry shortly or switch to another active model in Settings -> AI Provider Config.`;
  }

  if (status === 429 || /quota|rate limit|resource_exhausted/i.test(lower)) {
    return `${provider.toUpperCase()} rate limit or quota exceeded for "${modelId}". Please retry shortly or pick another model.`;
  }

  const snippet = raw.replace(/\s+/g, " ").trim().slice(0, 180);
  return snippet
    ? `${provider.toUpperCase()} (${modelId}) request failed: ${snippet}`
    : `AI provider request failed for ${provider.toUpperCase()} (${modelId}). Verify your key/model in AI Provider Config.`;
}

export async function testAiConnectionAndDiscoverModels(
  userId: string,
  input?: {
    provider?: AiProviderName;
    modelId?: string;
  }
): Promise<{
  ok: boolean;
  provider: AiProviderName;
  testedModel: string;
  message: string;
  availableModels: string[];
  suggestedModel?: string;
}> {
  const prefs = await getAiPreferences(userId);
  const provider = input?.provider ?? prefs.preferred_provider;
  const connection = await getRawConnectionForProvider(userId, provider);
  if (!connection) {
    throw new AppHttpError(
      `No active ${provider.toUpperCase()} API key stored yet. Save your key first.`,
      400,
      "AI_KEY_MISSING"
    );
  }

  const apiKey = decryptConnectionApiKey(connection);
  const testedModel =
    input?.modelId?.trim() ||
    (prefs.preferred_provider === provider ? prefs.preferred_model_id : "") ||
    connection.model_id ||
    PROVIDER_MODEL_CATALOG[provider].defaultModel;

  const availableModels = await fetchAvailableModelsForApiKey(provider, apiKey);

  try {
    const model = createLanguageModelFromApiKey(provider, testedModel, apiKey);
    await generateText({
      model,
      prompt: "Reply with OK.",
      maxOutputTokens: 12,
    });
    return {
      ok: true,
      provider,
      testedModel,
      message: `Connected cleanly to ${provider.toUpperCase()} using "${testedModel}".`,
      availableModels,
    };
  } catch (err) {
    const safeMsg = formatSafeProviderError(err, provider, testedModel);
    const suggestedModel =
      availableModels.find((m) => m !== testedModel) ??
      (LEGACY_MODEL_FALLBACKS[testedModel] &&
      LEGACY_MODEL_FALLBACKS[testedModel] !== testedModel
        ? LEGACY_MODEL_FALLBACKS[testedModel]
        : undefined);
    return {
      ok: false,
      provider,
      testedModel,
      message: safeMsg,
      availableModels,
      suggestedModel,
    };
  }
}

export async function runAssistantTurn(
  userId: string,
  userPrompt: string,
  options?: { executionMode?: "auto" | "preview" }
): Promise<{
  userMessage: AiMessageRow;
  assistantMessage: AiMessageRow;
}> {
  const prefs = await getAiPreferences(userId);
  const cleanPrompt = sanitizePlainText(userPrompt, 4000);
  const effectiveMode: "auto" | "preview" =
    options?.executionMode ??
    (prefs.auto_apply_mutations === true ? "auto" : "preview");

  const connection = prefs.ai_enabled
    ? await getRawConnectionForProvider(userId, prefs.preferred_provider)
    : null;
  const serverEnvModel =
    !connection && prefs.ai_enabled
      ? resolveServerEnvLanguageModel(
          prefs.preferred_provider,
          prefs.preferred_model_id
        )
      : null;

  const engine: AiMessageMeta["engine"] = connection
    ? "byok"
    : serverEnvModel
      ? "server_env"
      : "local_parser";

  const providerLabel = connection
    ? connection.provider
    : serverEnvModel
      ? serverEnvModel.provider
      : "local";
  let modelLabel = connection
    ? prefs.preferred_provider === connection.provider &&
      prefs.preferred_model_id?.trim()
      ? prefs.preferred_model_id.trim()
      : connection.model_id
    : serverEnvModel
      ? serverEnvModel.modelId
      : "schedule-parser-v1";

  const effectiveConsent: AiConsentScopes = {
    nutrition: prefs.consent_scopes?.nutrition ?? false,
    wellness: prefs.consent_scopes?.wellness ?? false,
    reflections: prefs.consent_scopes?.reflections ?? false,
    finance: prefs.consent_scopes?.finance ?? false,
  };

  const [conv, workspace, priorMessages] = await Promise.all([
    ensureConversation(userId, providerLabel, modelLabel),
    buildWorkspaceContext(userId, effectiveConsent),
    listAiMessages(userId),
  ]);

  const userMessage = await saveAiMessage(userId, {
    conversation_id: conv.id,
    role: "user",
    content: cleanPrompt,
    tool_calls: [],
    pending_confirmation: [],
  });

  const pendingCollector: PendingConfirmationAction[] = [];
  const usedToolNames: string[] = [];
  let responseText = "";
  let promptTokens = 0;
  let completionTokens = 0;

  try {
    if (engine === "byok" || engine === "server_env") {
      const tools = buildAiToolSet(
        userId,
        pendingCollector,
        usedToolNames,
        effectiveConsent
      );
      const historyMessages: ModelMessage[] = priorMessages
        .slice(-10)
        .filter((m) => m.role === "user" || m.role === "assistant")
        .map((m) => ({
          role: m.role as "user" | "assistant",
          content: m.content,
        }));

      const systemPrompt = [
        "You are the Personal Life OS schedule & life-automation agent.",
        "The user may paste a schedule paragraph, daily routine, grocery list, meal log, budget, expenses, goals, habits, reminders, or follow-up edits in natural language.",
        "Invoke all relevant structured CRUD tools in parallel across ALL features (routines, tasks, reminders, habits, goals, finance wallets/budgets/transactions/recurring bills, ration products/lists, nutrition foods/meals/logs/goals, schedule & notification preferences).",
        "Use the workspace context JSON below so you convert relative dates/times accurately into the user's IANA timezone, money into integer minor units, and reference existing entity IDs when updating, completing, logging, or deleting.",
        `Execution mode is "${effectiveMode}". Never invent numbers or IDs. If a scope appears in excludedScopes, explain that sharing for that scope is disabled in AI Settings instead of assuming no data exists. After invoking tools, summarize clearly what was queued or applied.`,
        `Live workspace context: ${workspace.promptContextText}`,
      ].join(" ");

      const invokeLlm = async (targetModelId: string, timeoutMs = 45_000) => {
        const model = connection
          ? buildProviderLanguageModel(connection, undefined, targetModelId)
          : resolveServerEnvLanguageModel(
              prefs.preferred_provider,
              targetModelId
            )!.model;
        return generateText({
          model,
          system: systemPrompt,
          messages: [...historyMessages, { role: "user", content: cleanPrompt }],
          tools,
          stopWhen: stepCountIs(15),
          maxRetries: 1,
          abortSignal: AbortSignal.timeout(timeoutMs),
        });
      };

      let result;
      try {
        result = await invokeLlm(modelLabel, 45_000);
      } catch (primaryErr) {
        const unavailable = isModelUnavailableError(primaryErr);
        const transient = isTransientProviderError(primaryErr);
        if (!unavailable && !transient) {
          throw primaryErr;
        }
        const activeProvider = providerLabel as AiProviderName;
        const catalogCandidates = PROVIDER_MODEL_CATALOG[activeProvider].models.filter(
          (m) => m !== modelLabel
        );
        let fallbackModelId =
          LEGACY_MODEL_FALLBACKS[modelLabel] &&
          LEGACY_MODEL_FALLBACKS[modelLabel] !== modelLabel
            ? LEGACY_MODEL_FALLBACKS[modelLabel]!
            : PROVIDER_MODEL_CATALOG[activeProvider].defaultModel !== modelLabel
              ? PROVIDER_MODEL_CATALOG[activeProvider].defaultModel
              : (catalogCandidates[0] ?? modelLabel);

        if (connection) {
          const liveModels = await fetchAvailableModelsForApiKey(
            activeProvider,
            decryptConnectionApiKey(connection)
          );
          if (liveModels.length > 0) {
            // Prefer a stable flash/haiku/mini model when falling back from an overloaded or missing model
            const preferredLive = liveModels.find(
              (m) =>
                m !== modelLabel &&
                /2\.5-flash|flash-preview|haiku|mini/i.test(m)
            );
            fallbackModelId =
              preferredLive ??
              liveModels.find((m) => m !== modelLabel) ??
              fallbackModelId;
          }
        }

        if (!fallbackModelId || fallbackModelId === modelLabel) {
          throw primaryErr;
        }

        // Reset partial tool collectors before clean retry on fallback model
        pendingCollector.length = 0;
        usedToolNames.length = 0;
        result = await invokeLlm(fallbackModelId, 45_000);
        modelLabel = fallbackModelId;

        // Only overwrite the saved preferred model when the primary model is permanently unavailable/deprecated.
        if (unavailable && prefs.preferred_provider === activeProvider) {
          await saveAiPreferences(userId, {
            ai_enabled: prefs.ai_enabled,
            preferred_provider: activeProvider,
            preferred_model_id: fallbackModelId,
            allow_insights_on_dashboard: prefs.allow_insights_on_dashboard,
            auto_apply_mutations: prefs.auto_apply_mutations,
          }).catch(() => {});
        }
      }

      responseText = result.text;
      promptTokens = result.usage?.inputTokens ?? 0;
      completionTokens = result.usage?.outputTokens ?? 0;
    } else {
      const parsed = await parseParagraphWithLocalEngine(
        cleanPrompt,
        workspace.parserContext
      );
      pendingCollector.push(...parsed.pendingActions);
      usedToolNames.push(...parsed.usedToolNames);
      responseText = parsed.summaryText;
    }

    const autoEnabledSet = new Set<ModuleKey>();
    let finalActions: PendingConfirmationAction[] = pendingCollector;

    if (effectiveMode === "auto" && pendingCollector.length > 0) {
      const appliedActions: PendingConfirmationAction[] = [];
      for (const act of pendingCollector) {
        if (ALWAYS_CONFIRM_AI_TOOLS.has(act.toolName)) {
          // Server-enforced mandatory confirmation gate for destructive,
          // financial, and preference mutations regardless of UI mode.
          appliedActions.push({ ...act, status: "pending" });
          continue;
        }
        try {
          const outcome = await executeSingleAiMutation(userId, act);
          for (const mod of outcome.autoEnabledModules) {
            autoEnabledSet.add(mod);
          }
          appliedActions.push({
            ...act,
            status: "confirmed",
            resultEntityId: outcome.createdId,
            undoSnapshot: outcome.undoSnapshot,
          });
        } catch (err) {
          appliedActions.push({
            ...act,
            status: "failed",
            errorMessage:
              err instanceof Error ? err.message : "Failed to apply action.",
          });
        }
      }
      finalActions = appliedActions;

      const okCount = finalActions.filter((a) => a.status === "confirmed").length;
      const pendingCount = finalActions.filter((a) => a.status === "pending").length;
      const failCount = finalActions.filter((a) => a.status === "failed").length;
      if (!responseText || engine === "local_parser") {
        responseText = `Applied ${okCount} low-risk item(s)${
          pendingCount
            ? `, queued ${pendingCount} financial/destructive/preference action(s) for explicit confirmation`
            : ""
        }${failCount ? ` (${failCount} failed)` : ""}.${
          autoEnabledSet.size > 0
            ? ` Auto-enabled module(s): ${Array.from(autoEnabledSet).join(", ")}.`
            : ""
        } You can review pending cards or click Undo All to roll back.`;
      }
    } else if (!responseText) {
      responseText = pendingCollector.length
        ? `Prepared ${pendingCollector.length} action(s) below. Review and click Apply All to save.`
        : "Done.";
    }

    const assistantMessage = await saveAiMessage(userId, {
      conversation_id: conv.id,
      role: "assistant",
      content: responseText,
      tool_calls: usedToolNames.map((name) => ({ toolName: name, args: {} })),
      pending_confirmation: finalActions,
      meta: {
        executionMode: effectiveMode,
        engine,
        ...(autoEnabledSet.size > 0
          ? { autoEnabledModules: Array.from(autoEnabledSet) }
          : {}),
      },
    });

    await recordAiUsageLog(userId, {
      provider: providerLabel,
      model_id: modelLabel,
      action_type:
        effectiveMode === "auto" ? "schedule_auto_apply" : "chat_preview",
      tool_names: Array.from(new Set(usedToolNames)),
      prompt_tokens: promptTokens,
      completion_tokens: completionTokens,
      status: "success",
      error_code: null,
    });

    return { userMessage, assistantMessage };
  } catch (err) {
    await recordAiUsageLog(userId, {
      provider: providerLabel,
      model_id: modelLabel,
      action_type: "chat",
      tool_names: Array.from(new Set(usedToolNames)),
      prompt_tokens: 0,
      completion_tokens: 0,
      status: "error",
      error_code: "PROVIDER_CALL_FAILED",
    });

    if (err instanceof AppHttpError) throw err;
    throw new AppHttpError(
      formatSafeProviderError(
        err,
        (providerLabel === "local"
          ? prefs.preferred_provider
          : providerLabel) as AiProviderName,
        modelLabel
      ),
      502,
      "PROVIDER_ERROR"
    );
  }
}

export async function confirmOrDiscardAiAction(
  userId: string,
  input: {
    messageId: string;
    actionId: string;
    decision: "confirm" | "discard";
  }
): Promise<{
  action: PendingConfirmationAction;
  actions?: PendingConfirmationAction[];
  createdId?: string;
  autoEnabledModules?: ModuleKey[];
}> {
  const { msg, claimedIds } = await claimPendingActionsInMessage(
    userId,
    input.messageId,
    input.actionId,
    "pending"
  );
  const claimedSet = new Set(claimedIds);

  // Batch confirm/discard all pending actions on this message
  if (input.actionId === "all") {
    const autoEnabledSet = new Set<ModuleKey>();
    const nextPending: PendingConfirmationAction[] = [];

    for (const act of msg.pending_confirmation) {
      if (!claimedSet.has(act.actionId)) {
        nextPending.push(act);
        continue;
      }
      if (input.decision === "discard") {
        nextPending.push({ ...act, status: "discarded" });
      } else {
        try {
          const outcome = await executeSingleAiMutation(userId, act);
          outcome.autoEnabledModules.forEach((m) => autoEnabledSet.add(m));
          nextPending.push({
            ...act,
            status: "confirmed",
            resultEntityId: outcome.createdId,
            undoSnapshot: outcome.undoSnapshot,
          });
        } catch (err) {
          nextPending.push({
            ...act,
            status: "failed",
            errorMessage:
              err instanceof Error ? err.message : "Action failed.",
          });
        }
      }
    }

    const enabledArr = Array.from(autoEnabledSet);
    if (claimedIds.length > 0) {
      await persistUpdatedMessagePending(
        userId,
        input.messageId,
        nextPending.filter((a) => claimedSet.has(a.actionId)),
        enabledArr
      );
    }

    const first = nextPending[0];
    if (!first) {
      throw new AppHttpError(
        "No pending actions found for this message.",
        400,
        "NO_PENDING_ACTIONS"
      );
    }
    return {
      action: first,
      actions: nextPending,
      createdId: first.resultEntityId,
      autoEnabledModules: enabledArr,
    };
  }

  // Single action confirmation (preserves exact existing API contract)
  const target = msg.pending_confirmation.find(
    (a) => a.actionId === input.actionId
  );
  if (!target) {
    throw new AppHttpError(
      "Pending confirmation action not found.",
      404,
      "NOT_FOUND"
    );
  }

  if (!claimedSet.has(target.actionId)) {
    return { action: target, createdId: target.resultEntityId };
  }

  let updatedAction: PendingConfirmationAction;
  let createdId: string | undefined;
  let autoEnabledModules: ModuleKey[] = [];

  if (input.decision === "discard") {
    updatedAction = { ...target, status: "discarded" };
  } else {
    try {
      const outcome = await executeSingleAiMutation(userId, target);
      createdId = outcome.createdId;
      autoEnabledModules = outcome.autoEnabledModules;
      updatedAction = {
        ...target,
        status: "confirmed",
        resultEntityId: createdId,
        undoSnapshot: outcome.undoSnapshot,
      };
    } catch (err) {
      await persistUpdatedMessagePending(userId, input.messageId, [
        { ...target, status: "pending" },
      ]);
      throw err;
    }
  }

  await persistUpdatedMessagePending(
    userId,
    input.messageId,
    [updatedAction],
    autoEnabledModules
  );

  return { action: updatedAction, createdId, autoEnabledModules };
}

export async function undoAiAction(
  userId: string,
  input: {
    messageId: string;
    actionId: string;
  }
): Promise<{
  actions: PendingConfirmationAction[];
  revertedCount: number;
}> {
  const { msg, claimedIds } = await claimPendingActionsInMessage(
    userId,
    input.messageId,
    input.actionId,
    "confirmed"
  );
  const claimedSet = new Set(claimedIds);

  if (input.actionId !== "all") {
    const target = msg.pending_confirmation.find(
      (a) => a.actionId === input.actionId
    );
    if (!target) {
      throw new AppHttpError("Action not found.", 404, "NOT_FOUND");
    }
    if (!claimedSet.has(target.actionId)) {
      return { actions: msg.pending_confirmation, revertedCount: 0 };
    }
    let reverted: PendingConfirmationAction;
    try {
      reverted = await undoSingleAiMutation(userId, target);
    } catch (err) {
      await persistUpdatedMessagePending(userId, input.messageId, [
        { ...target, status: "confirmed" },
      ]);
      throw err;
    }
    const nextPending = msg.pending_confirmation.map((a) =>
      a.actionId === input.actionId ? reverted : a
    );
    await persistUpdatedMessagePending(userId, input.messageId, [reverted]);
    return {
      actions: nextPending,
      revertedCount: reverted.status === "reverted" ? 1 : 0,
    };
  }

  // Undo all confirmed actions in reverse execution order
  const working = [...msg.pending_confirmation];
  const touched: PendingConfirmationAction[] = [];
  let revertedCount = 0;
  for (let i = working.length - 1; i >= 0; i--) {
    const item = working[i]!;
    if (claimedSet.has(item.actionId) && item.undoSnapshot) {
      const updated = await undoSingleAiMutation(userId, item);
      if (updated.status === "reverted") revertedCount++;
      working[i] = updated;
      touched.push(updated);
    }
  }

  if (touched.length > 0) {
    await persistUpdatedMessagePending(userId, input.messageId, touched);
  }
  return { actions: working, revertedCount };
}

export async function verifyEncryptedConnectionDecryptionForTest(
  userId: string,
  provider: AiProviderName,
  overrideKey?: string
): Promise<string | null> {
  const conn = await getRawConnectionForProvider(userId, provider);
  if (!conn) return null;
  return decryptSecret(
    {
      encryptedKey: conn.encrypted_key,
      keyIv: conn.key_iv,
      keyAuthTag: conn.key_auth_tag,
    },
    overrideKey
  );
}
