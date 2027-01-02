import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isFirebaseConfigured, isLocalHarnessAllowed } from "@/lib/env";
import { getAdminDb, getAdminStorage } from "@/lib/firebase/admin";
import {
  idempotencyDoc,
  readIdempotencyRecord,
  runIdempotentCreate,
  userCollection,
  writeIdempotencyRecord,
} from "@/lib/firebase/firestore";
import { computeChangedFields } from "@/lib/offline/conflict";
import { addMinor, subtractMinor, sumMinor } from "@/lib/money";
import { recordAuditLog } from "@/lib/security/audit";
import { AppHttpError, sanitizePlainText } from "@/lib/security/sanitize";
import {
  getHarnessCollection,
  mutateHarnessCollection,
  mutateHarnessState,
} from "@/services/database/harness";
import type {
  BudgetCategoryRow,
  BudgetRow,
  BudgetSummarySnapshot,
  RecurringTransactionRow,
  TransactionRow,
  TransactionStatus,
  TransactionType,
  WalletRow,
} from "./types";

/**
 * Computes how an individual transaction impacts a wallet's balance.
 * Critical invariant: ONLY 'actual' transactions modify wallet balances.
 * 'planned', 'reserved', and 'cancelled' never touch actual money.
 */
export function computeWalletDeltaMinor(
  type: TransactionType,
  status: TransactionStatus,
  amountMinor: number
): number {
  if (status !== "actual") return 0;
  if (type === "income") return amountMinor;
  if (type === "expense") return -amountMinor;
  if (type === "transfer") return -amountMinor;
  return 0;
}

/**
 * Returns per-wallet net deltas for a transaction.
 * Transfers debit `wallet_id` and credit `destination_wallet_id` atomically.
 */
export function computeTransactionWalletDeltas(tx: {
  type: TransactionType;
  status: TransactionStatus;
  amount_minor: number;
  wallet_id: string | null;
  destination_wallet_id?: string | null;
}): Map<string, number> {
  const deltas = new Map<string, number>();
  if (tx.status !== "actual" || tx.amount_minor === 0) return deltas;

  if (tx.type === "income" && tx.wallet_id) {
    deltas.set(tx.wallet_id, (deltas.get(tx.wallet_id) ?? 0) + tx.amount_minor);
  } else if (tx.type === "expense" && tx.wallet_id) {
    deltas.set(tx.wallet_id, (deltas.get(tx.wallet_id) ?? 0) - tx.amount_minor);
  } else if (tx.type === "transfer") {
    if (tx.wallet_id) {
      deltas.set(tx.wallet_id, (deltas.get(tx.wallet_id) ?? 0) - tx.amount_minor);
    }
    if (tx.destination_wallet_id && tx.destination_wallet_id !== tx.wallet_id) {
      deltas.set(
        tx.destination_wallet_id,
        (deltas.get(tx.destination_wallet_id) ?? 0) + tx.amount_minor
      );
    }
  }
  return deltas;
}

export function assertOwnedReceiptPath(
  userId: string,
  receiptPath?: string | null
): void {
  if (!receiptPath) return;
  if (
    receiptPath.includes("..") ||
    receiptPath.includes("\\") ||
    !receiptPath.startsWith(`receipts/${userId}/`) ||
    !/^receipts\/[A-Za-z0-9_-]{1,128}\/[A-Za-z0-9][A-Za-z0-9._-]{0,160}\.(jpg|jpeg|png|webp|pdf)$/.test(
      receiptPath
    )
  ) {
    throw new AppHttpError(
      "Receipt path must belong to the authenticated user.",
      403,
      "INVALID_RECEIPT_PATH"
    );
  }
}

function tryDeleteLocalReceiptFile(
  userId: string,
  receiptPath?: string | null
): void {
  if (!receiptPath || !isLocalHarnessAllowed()) return;
  try {
    if (!receiptPath.startsWith(`receipts/${userId}/`) || receiptPath.includes("..")) {
      return;
    }
    const baseDir =
      process.env.VERCEL === "1"
        ? path.resolve(os.tmpdir())
        : path.resolve(process.cwd(), ".tmp");
    const userRoot = path.resolve(baseDir, "receipts", userId);
    const resolved = path.resolve(baseDir, receiptPath);
    if (resolved.startsWith(`${userRoot}${path.sep}`) && fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
  } catch {
    // Non-fatal orphan cleanup
  }
}

async function tryDeleteFirebaseReceiptFile(
  userId: string,
  receiptPath?: string | null
): Promise<void> {
  if (!receiptPath || !isFirebaseConfigured()) return;
  try {
    if (
      !receiptPath.startsWith(`receipts/${userId}/`) ||
      receiptPath.includes("..") ||
      receiptPath.includes("\\")
    ) {
      return;
    }
    const storage = getAdminStorage();
    if (!storage) return;
    await storage.bucket().file(receiptPath).delete({ ignoreNotFound: true });
  } catch {
    // Non-fatal orphan cleanup — never roll back deleted ledger entry
  }
}

/**
 * Aggregates budget metrics separating actual spend from reserved and planned items.
 * Strictly scopes to matching currency and inclusive period_start..period_end dates.
 */
export function computeBudgetSnapshot(
  budget: BudgetRow,
  transactions: readonly TransactionRow[]
): BudgetSummarySnapshot {
  const scoped = transactions.filter((t) => {
    if (t.budget_id !== budget.id) return false;
    if (t.currency !== budget.currency) return false;
    const txDate = t.occurred_at.slice(0, 10);
    if (budget.period_start && txDate < budget.period_start) return false;
    if (budget.period_end && txDate > budget.period_end) return false;
    return true;
  });

  const actualSpendMinor = sumMinor(
    scoped
      .filter((t) => t.type === "expense" && t.status === "actual")
      .map((t) => t.amount_minor)
  );
  const reservedMinor = sumMinor(
    scoped
      .filter((t) => t.type === "expense" && t.status === "reserved")
      .map((t) => t.amount_minor)
  );
  const plannedMinor = sumMinor(
    scoped
      .filter((t) => t.type === "expense" && t.status === "planned")
      .map((t) => t.amount_minor)
  );
  const actualIncomeMinor = sumMinor(
    scoped
      .filter((t) => t.type === "income" && t.status === "actual")
      .map((t) => t.amount_minor)
  );

  const remainingMinor = subtractMinor(
    budget.total_limit_minor,
    actualSpendMinor
  );
  const utilizationPct =
    budget.total_limit_minor > 0
      ? Math.round((actualSpendMinor * 100) / budget.total_limit_minor)
      : 0;
  const alertTriggered =
    budget.total_limit_minor > 0 &&
    utilizationPct >= budget.alert_threshold_pct;

  return {
    budgetId: budget.id,
    name: budget.name,
    currency: budget.currency,
    totalLimitMinor: budget.total_limit_minor,
    actualSpendMinor,
    reservedMinor,
    plannedMinor,
    actualIncomeMinor,
    remainingMinor,
    utilizationPct,
    alertTriggered,
  };
}

export function summarizeTransactionsByCategory(
  transactions: readonly TransactionRow[]
): Array<{ category: string; amountMinor: number }> {
  const map = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.type !== "expense" || tx.status !== "actual") continue;
    const key = tx.category_name || "General";
    map.set(key, addMinor(map.get(key) ?? 0, tx.amount_minor));
  }
  return Array.from(map.entries())
    .map(([category, amountMinor]) => ({ category, amountMinor }))
    .sort((a, b) => b.amountMinor - a.amountMinor);
}

// ============================================================================
// Repository Layer (Firestore in configured mode, Harness in local/test)
// ============================================================================

export async function listWallets(userId: string): Promise<WalletRow[]> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const snap = await userCollection(db, userId, "wallets")
      .where("is_archived", "==", false)
      .get();
    return (snap.docs.map((d) => d.data()) as WalletRow[]).sort((a, b) =>
      a.created_at.localeCompare(b.created_at)
    );
  }
  if (!isLocalHarnessAllowed()) return [];
  return getHarnessCollection<WalletRow>("wallets", userId).filter(
    (w) => !w.is_archived
  );
}

export async function createWallet(
  userId: string,
  input: {
    name: string;
    type: WalletRow["type"];
    currency: string;
    opening_balance_minor: number;
  },
  idempotencyKey?: string | null
): Promise<WalletRow> {
  const now = new Date().toISOString();
  const cleanName = sanitizePlainText(input.name, 80);

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const { row, deduplicated } = await runIdempotentCreate<WalletRow>(db, {
      userId,
      collectionName: "wallets",
      idempotencyKey,
      buildRow: (docId) => ({
        id: docId,
        user_id: userId,
        name: cleanName,
        type: input.type,
        currency: input.currency.toUpperCase(),
        opening_balance_minor: input.opening_balance_minor,
        current_balance_minor: input.opening_balance_minor,
        is_archived: false,
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      }),
    });
    if (!deduplicated) {
      await recordAuditLog({
        userId,
        action: "finance.wallet_created",
        entityType: "wallet",
        entityId: row.id,
      });
    }
    return row;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);

  const created = mutateHarnessCollection<WalletRow>(
    "wallets",
    userId,
    (allRows, userRows) => {
      if (idempotencyKey) {
        const dup = userRows.find((r) => r.idempotency_key === idempotencyKey);
        if (dup) return { nextRows: allRows, result: dup };
      }
      const row: WalletRow = {
        id: crypto.randomUUID(),
        user_id: userId,
        name: cleanName,
        type: input.type,
        currency: input.currency.toUpperCase(),
        opening_balance_minor: input.opening_balance_minor,
        current_balance_minor: input.opening_balance_minor,
        is_archived: false,
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      };
      return { nextRows: [...allRows, row], result: row };
    }
  ) as WalletRow;

  await recordAuditLog({
    userId,
    action: "finance.wallet_created",
    entityType: "wallet",
    entityId: created.id,
  });

  return created;
}

export async function getWalletById(
  userId: string,
  walletId: string
): Promise<WalletRow | null> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const snap = await userCollection(db, userId, "wallets").doc(walletId).get();
    return snap.exists ? (snap.data() as WalletRow) : null;
  }
  if (!isLocalHarnessAllowed()) return null;
  return (
    getHarnessCollection<WalletRow>("wallets", userId).find(
      (w) => w.id === walletId
    ) ?? null
  );
}

export async function updateWallet(
  userId: string,
  walletId: string,
  patch: Partial<{
    name: string;
    type: WalletRow["type"];
    currency: string;
    is_archived: boolean;
  }>
): Promise<WalletRow> {
  const now = new Date().toISOString();
  const cleanName =
    patch.name !== undefined ? sanitizePlainText(patch.name, 80) : undefined;
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const ref = userCollection(db, userId, "wallets").doc(walletId);
    const snap = await ref.get();
    if (!snap.exists) throw new AppHttpError("Wallet not found", 404, "NOT_FOUND");
    const cur = snap.data() as WalletRow;
    const next: WalletRow = {
      ...cur,
      ...(cleanName !== undefined ? { name: cleanName } : {}),
      ...(patch.type !== undefined ? { type: patch.type } : {}),
      ...(patch.currency !== undefined
        ? { currency: patch.currency.toUpperCase() }
        : {}),
      ...(patch.is_archived !== undefined
        ? { is_archived: patch.is_archived }
        : {}),
      updated_at: now,
    };
    await ref.set(next);
    return next;
  }
  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const updated = mutateHarnessCollection<WalletRow>(
    "wallets",
    userId,
    (allRows) => {
      let found: WalletRow | null = null;
      const nextRows = allRows.map((w) => {
        if (w.id === walletId && w.user_id === userId) {
          found = {
            ...w,
            ...(cleanName !== undefined ? { name: cleanName } : {}),
            ...(patch.type !== undefined ? { type: patch.type } : {}),
            ...(patch.currency !== undefined
              ? { currency: patch.currency.toUpperCase() }
              : {}),
            ...(patch.is_archived !== undefined
              ? { is_archived: patch.is_archived }
              : {}),
            updated_at: now,
          };
          return found;
        }
        return w;
      });
      return { nextRows, result: found };
    }
  ) as WalletRow | null;
  if (!updated) throw new AppHttpError("Wallet not found", 404, "NOT_FOUND");
  return updated;
}

export async function deleteWallet(
  userId: string,
  walletId: string
): Promise<void> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const ref = userCollection(db, userId, "wallets").doc(walletId);
    const snap = await ref.get();
    if (!snap.exists) throw new AppHttpError("Wallet not found", 404, "NOT_FOUND");
    const [srcTx, dstTx, recRef, listRef] = await Promise.all([
      userCollection(db, userId, "transactions")
        .where("wallet_id", "==", walletId)
        .limit(1)
        .get(),
      userCollection(db, userId, "transactions")
        .where("destination_wallet_id", "==", walletId)
        .limit(1)
        .get(),
      userCollection(db, userId, "recurring_transactions")
        .where("wallet_id", "==", walletId)
        .limit(1)
        .get(),
      userCollection(db, userId, "shopping_lists")
        .where("target_wallet_id", "==", walletId)
        .limit(1)
        .get(),
    ]);
    if (!srcTx.empty || !dstTx.empty || !recRef.empty || !listRef.empty) {
      throw new AppHttpError(
        "This wallet has linked transactions, recurring rules, or shopping lists. Archive it instead of deleting.",
        409,
        "WALLET_INUSE"
      );
    }
    await ref.delete();
    return;
  }
  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  mutateHarnessState((state) => {
    const wallets = (state.collections.wallets ?? []) as unknown as WalletRow[];
    const exists = wallets.some(
      (w) => w.id === walletId && w.user_id === userId
    );
    if (!exists) {
      throw new AppHttpError("Wallet not found", 404, "NOT_FOUND");
    }
    const transactions = (state.collections.transactions ??
      []) as unknown as TransactionRow[];
    const recurring = (state.collections.recurring_transactions ??
      []) as unknown as RecurringTransactionRow[];
    const lists = (state.collections.shopping_lists ??
      []) as unknown as Array<{ user_id: string; target_wallet_id?: string | null }>;
    const inUse =
      transactions.some(
        (t) =>
          t.user_id === userId &&
          (t.wallet_id === walletId || t.destination_wallet_id === walletId)
      ) ||
      recurring.some((r) => r.user_id === userId && r.wallet_id === walletId) ||
      lists.some((l) => l.user_id === userId && l.target_wallet_id === walletId);
    if (inUse) {
      throw new AppHttpError(
        "This wallet has linked transactions, recurring rules, or shopping lists. Archive it instead of deleting.",
        409,
        "WALLET_IN_USE"
      );
    }
    state.collections.wallets = wallets.filter(
      (w) => !(w.id === walletId && w.user_id === userId)
    ) as unknown as Array<Record<string, unknown>>;
  });
}

export async function listBudgets(userId: string): Promise<{
  budgets: BudgetRow[];
  categories: BudgetCategoryRow[];
}> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const [bSnap, cSnap] = await Promise.all([
      userCollection(db, userId, "budgets").get(),
      userCollection(db, userId, "budget_categories").get(),
    ]);
    const budgets = (bSnap.docs.map((d) => d.data()) as BudgetRow[]).sort(
      (a, b) => b.period_start.localeCompare(a.period_start)
    );
    const categories = cSnap.docs.map((d) => d.data()) as BudgetCategoryRow[];
    return { budgets, categories };
  }

  if (!isLocalHarnessAllowed()) return { budgets: [], categories: [] };
  return {
    budgets: getHarnessCollection<BudgetRow>("budgets", userId).sort((a, b) =>
      b.period_start.localeCompare(a.period_start)
    ),
    categories: getHarnessCollection<BudgetCategoryRow>(
      "budget_categories",
      userId
    ),
  };
}

export async function createBudget(
  userId: string,
  input: {
    name: string;
    period_type: "monthly" | "custom";
    period_start: string;
    period_end: string;
    total_limit_minor: number;
    currency: string;
    alert_threshold_pct: number;
    categories?: Array<{ name: string; allocated_minor: number; color: string }>;
  },
  idempotencyKey?: string | null
): Promise<BudgetRow> {
  const now = new Date().toISOString();
  const cleanName = sanitizePlainText(input.name, 100);

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const { row, deduplicated } = await runIdempotentCreate<BudgetRow>(db, {
      userId,
      collectionName: "budgets",
      idempotencyKey,
      buildRow: (docId) => ({
        id: docId,
        user_id: userId,
        name: cleanName,
        period_type: input.period_type,
        period_start: input.period_start,
        period_end: input.period_end,
        total_limit_minor: input.total_limit_minor,
        currency: input.currency.toUpperCase(),
        alert_threshold_pct: input.alert_threshold_pct,
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      }),
      afterWrite: (budget, tx) => {
        if (!input.categories?.length) return;
        const catCol = userCollection(db, userId, "budget_categories");
        for (const cat of input.categories) {
          const catRef = catCol.doc();
          const catRow: BudgetCategoryRow = {
            id: catRef.id,
            user_id: userId,
            budget_id: budget.id,
            name: sanitizePlainText(cat.name, 60),
            allocated_minor: cat.allocated_minor,
            color: cat.color,
            icon: "tag",
            idempotency_key: null,
            created_at: now,
            updated_at: now,
          };
          tx.set(catRef, catRow);
        }
      },
    });
    if (!deduplicated) {
      await recordAuditLog({
        userId,
        action: "finance.budget_created",
        entityType: "budget",
        entityId: row.id,
      });
    }
    return row;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);

  const budget = mutateHarnessCollection<BudgetRow>(
    "budgets",
    userId,
    (allRows, userRows) => {
      if (idempotencyKey) {
        const dup = userRows.find((r) => r.idempotency_key === idempotencyKey);
        if (dup) return { nextRows: allRows, result: dup };
      }
      const row: BudgetRow = {
        id: crypto.randomUUID(),
        user_id: userId,
        name: cleanName,
        period_type: input.period_type,
        period_start: input.period_start,
        period_end: input.period_end,
        total_limit_minor: input.total_limit_minor,
        currency: input.currency.toUpperCase(),
        alert_threshold_pct: input.alert_threshold_pct,
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      };
      return { nextRows: [...allRows, row], result: row };
    }
  ) as BudgetRow;

  if (input.categories?.length) {
    mutateHarnessCollection<BudgetCategoryRow>(
      "budget_categories",
      userId,
      (allRows) => {
        const additions: BudgetCategoryRow[] = input.categories!.map((cat) => ({
          id: crypto.randomUUID(),
          user_id: userId,
          budget_id: budget.id,
          name: sanitizePlainText(cat.name, 60),
          allocated_minor: cat.allocated_minor,
          color: cat.color,
          icon: "tag",
          idempotency_key: null,
          created_at: now,
          updated_at: now,
        }));
        return { nextRows: [...allRows, ...additions], result: additions };
      }
    );
  }

  await recordAuditLog({
    userId,
    action: "finance.budget_created",
    entityType: "budget",
    entityId: budget.id,
  });

  return budget;
}

export async function getBudgetById(
  userId: string,
  budgetId: string
): Promise<BudgetRow | null> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const snap = await userCollection(db, userId, "budgets").doc(budgetId).get();
    return snap.exists ? (snap.data() as BudgetRow) : null;
  }
  if (!isLocalHarnessAllowed()) return null;
  return (
    getHarnessCollection<BudgetRow>("budgets", userId).find(
      (b) => b.id === budgetId
    ) ?? null
  );
}

export async function updateBudget(
  userId: string,
  budgetId: string,
  patch: Partial<{
    name: string;
    period_type: "monthly" | "custom";
    period_start: string;
    period_end: string;
    total_limit_minor: number;
    currency: string;
    alert_threshold_pct: number;
  }>
): Promise<BudgetRow> {
  const now = new Date().toISOString();
  const cleanName =
    patch.name !== undefined ? sanitizePlainText(patch.name, 100) : undefined;
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const ref = userCollection(db, userId, "budgets").doc(budgetId);
    const snap = await ref.get();
    if (!snap.exists) throw new AppHttpError("Budget not found", 404, "NOT_FOUND");
    const cur = snap.data() as BudgetRow;
    const next: BudgetRow = {
      ...cur,
      ...(cleanName !== undefined ? { name: cleanName } : {}),
      ...(patch.period_type !== undefined
        ? { period_type: patch.period_type }
        : {}),
      ...(patch.period_start !== undefined
        ? { period_start: patch.period_start }
        : {}),
      ...(patch.period_end !== undefined
        ? { period_end: patch.period_end }
        : {}),
      ...(patch.total_limit_minor !== undefined
        ? { total_limit_minor: patch.total_limit_minor }
        : {}),
      ...(patch.currency !== undefined
        ? { currency: patch.currency.toUpperCase() }
        : {}),
      ...(patch.alert_threshold_pct !== undefined
        ? { alert_threshold_pct: patch.alert_threshold_pct }
        : {}),
      updated_at: now,
    };
    await ref.set(next);
    return next;
  }
  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const updated = mutateHarnessCollection<BudgetRow>(
    "budgets",
    userId,
    (allRows) => {
      let found: BudgetRow | null = null;
      const nextRows = allRows.map((b) => {
        if (b.id === budgetId && b.user_id === userId) {
          found = {
            ...b,
            ...(cleanName !== undefined ? { name: cleanName } : {}),
            ...(patch.period_type !== undefined
              ? { period_type: patch.period_type }
              : {}),
            ...(patch.period_start !== undefined
              ? { period_start: patch.period_start }
              : {}),
            ...(patch.period_end !== undefined
              ? { period_end: patch.period_end }
              : {}),
            ...(patch.total_limit_minor !== undefined
              ? { total_limit_minor: patch.total_limit_minor }
              : {}),
            ...(patch.currency !== undefined
              ? { currency: patch.currency.toUpperCase() }
              : {}),
            ...(patch.alert_threshold_pct !== undefined
              ? { alert_threshold_pct: patch.alert_threshold_pct }
              : {}),
            updated_at: now,
          };
          return found;
        }
        return b;
      });
      return { nextRows, result: found };
    }
  ) as BudgetRow | null;
  if (!updated) throw new AppHttpError("Budget not found", 404, "NOT_FOUND");
  return updated;
}

export async function deleteBudget(
  userId: string,
  budgetId: string
): Promise<void> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const ref = userCollection(db, userId, "budgets").doc(budgetId);
    const snap = await ref.get();
    if (!snap.exists) throw new AppHttpError("Budget not found", 404);
    const [catsSnap, txSnap, recSnap, listSnap] = await Promise.all([
      userCollection(db, userId, "budget_categories")
        .where("budget_id", "==", budgetId)
        .get(),
      userCollection(db, userId, "transactions")
        .where("budget_id", "==", budgetId)
        .get(),
      userCollection(db, userId, "recurring_transactions")
        .where("budget_id", "==", budgetId)
        .get(),
      userCollection(db, userId, "shopping_lists")
        .where("target_budget_id", "==", budgetId)
        .get(),
    ]);
    const ops: Array<(batch: FirebaseFirestore.WriteBatch) => void> = [];
    catsSnap.docs.forEach((d) => ops.push((b) => b.delete(d.ref)));
    txSnap.docs.forEach((d) => ops.push((b) => b.update(d.ref, { budget_id: null })));
    recSnap.docs.forEach((d) => ops.push((b) => b.update(d.ref, { budget_id: null })));
    listSnap.docs.forEach((d) =>
      ops.push((b) => b.update(d.ref, { target_budget_id: null }))
    );
    ops.push((b) => b.delete(ref));
    for (let i = 0; i < ops.length; i += 450) {
      const batch = db.batch();
      ops.slice(i, i + 450).forEach((fn) => fn(batch));
      await batch.commit();
    }
    return;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const removed = mutateHarnessCollection<BudgetRow>(
    "budgets",
    userId,
    (allRows) => {
      const target = allRows.find(
        (r) => r.id === budgetId && r.user_id === userId
      );
      if (!target) return { nextRows: allRows, result: false };
      return {
        nextRows: allRows.filter((r) => r.id !== budgetId),
        result: true,
      };
    }
  ) as boolean;

  if (!removed) throw new AppHttpError("Budget not found", 404);
  mutateHarnessState((state) => {
    const cats = (state.collections.budget_categories ??
      []) as unknown as BudgetCategoryRow[];
    state.collections.budget_categories = cats.filter(
      (c) => !(c.budget_id === budgetId && c.user_id === userId)
    ) as unknown as Array<Record<string, unknown>>;
    const txs = (state.collections.transactions ??
      []) as unknown as TransactionRow[];
    state.collections.transactions = txs.map((t) =>
      t.user_id === userId && t.budget_id === budgetId
        ? { ...t, budget_id: null }
        : t
    ) as unknown as Array<Record<string, unknown>>;
    const recs = (state.collections.recurring_transactions ??
      []) as unknown as RecurringTransactionRow[];
    state.collections.recurring_transactions = recs.map((r) =>
      r.user_id === userId && r.budget_id === budgetId
        ? { ...r, budget_id: null }
        : r
    ) as unknown as Array<Record<string, unknown>>;
    const lists = (state.collections.shopping_lists ??
      []) as unknown as Array<{ user_id: string; target_budget_id?: string | null }>;
    state.collections.shopping_lists = lists.map((l) =>
      l.user_id === userId && l.target_budget_id === budgetId
        ? { ...l, target_budget_id: null }
        : l
    ) as unknown as Array<Record<string, unknown>>;
  });
}

export interface TransactionFilters {
  search?: string;
  status?: TransactionStatus;
  type?: TransactionType;
  category?: string;
  walletId?: string;
  budgetId?: string;
}

export async function listTransactions(
  userId: string,
  filters?: TransactionFilters
): Promise<TransactionRow[]> {
  let rows: TransactionRow[];

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const snap = await userCollection(db, userId, "transactions")
      .orderBy("occurred_at", "desc")
      .get();
    rows = snap.docs.map((d) => d.data()) as TransactionRow[];
  } else if (isLocalHarnessAllowed()) {
    rows = getHarnessCollection<TransactionRow>("transactions", userId).sort(
      (a, b) => b.occurred_at.localeCompare(a.occurred_at)
    );
  } else {
    rows = [];
  }

  if (filters?.status) rows = rows.filter((r) => r.status === filters.status);
  if (filters?.type) rows = rows.filter((r) => r.type === filters.type);
  if (filters?.walletId) {
    rows = rows.filter((r) => r.wallet_id === filters.walletId);
  }
  if (filters?.budgetId) {
    rows = rows.filter((r) => r.budget_id === filters.budgetId);
  }
  if (filters?.category) {
    rows = rows.filter((r) => r.category_name === filters.category);
  }
  if (filters?.search?.trim()) {
    const q = filters.search.trim().toLowerCase();
    rows = rows.filter(
      (r) =>
        r.merchant_or_title.toLowerCase().includes(q) ||
        r.category_name.toLowerCase().includes(q) ||
        r.notes.toLowerCase().includes(q)
    );
  }

  return rows;
}

export async function getTransactionById(
  userId: string,
  txId: string
): Promise<TransactionRow | null> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const snap = await userCollection(db, userId, "transactions")
      .doc(txId)
      .get();
    return snap.exists ? (snap.data() as TransactionRow) : null;
  }
  if (!isLocalHarnessAllowed()) return null;
  return (
    getHarnessCollection<TransactionRow>("transactions", userId).find(
      (t) => t.id === txId
    ) ?? null
  );
}

export async function createTransaction(
  userId: string,
  input: {
    wallet_id?: string | null;
    destination_wallet_id?: string | null;
    budget_id?: string | null;
    category_id?: string | null;
    type: TransactionType;
    status: TransactionStatus;
    amount_minor: number;
    currency: string;
    category_name: string;
    payment_method: string;
    merchant_or_title: string;
    notes: string;
    source_module: TransactionRow["source_module"];
    source_id?: string | null;
    receipt_path?: string | null;
    occurred_at?: string;
  },
  idempotencyKey?: string | null
): Promise<{ transaction: TransactionRow; deduplicated: boolean }> {
  const now = new Date().toISOString();
  const cleanTitle = sanitizePlainText(input.merchant_or_title, 140);
  const cleanNotes = sanitizePlainText(input.notes ?? "", 1000);
  const cleanCategory = sanitizePlainText(input.category_name || "General", 60);

  assertOwnedReceiptPath(userId, input.receipt_path);

  if (input.type === "transfer") {
    if (!input.wallet_id || !input.destination_wallet_id) {
      throw new AppHttpError(
        "Source and destination wallets are required for transfers.",
        422,
        "INVALID_TRANSFER"
      );
    }
    if (input.wallet_id === input.destination_wallet_id) {
      throw new AppHttpError(
        "Cannot transfer to the same wallet.",
        422,
        "SAME_WALLET_TRANSFER"
      );
    }
  }

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);

    const outcome = await db.runTransaction(async (tx) => {
      const txCol = userCollection(db, userId, "transactions");
      if (idempotencyKey) {
        const idemRef = idempotencyDoc(
          db,
          userId,
          `transactions:${idempotencyKey}`
        );
        const idemSnap = await tx.get(idemRef);
        if (idemSnap.exists) {
          const targetId = idemSnap.data()?.entityId as string | undefined;
          if (targetId) {
            const existingSnap = await tx.get(txCol.doc(targetId));
            if (existingSnap.exists) {
              return {
                transaction: existingSnap.data() as TransactionRow,
                deduplicated: true,
              };
            }
          }
        }
      }

      const walletCache = new Map<
        string,
        { ref: FirebaseFirestore.DocumentReference; row: WalletRow }
      >();
      const walletIdsToLoad = new Set<string>();
      if (input.wallet_id) walletIdsToLoad.add(input.wallet_id);
      if (input.destination_wallet_id) {
        walletIdsToLoad.add(input.destination_wallet_id);
      }

      for (const wid of walletIdsToLoad) {
        const wRef = userCollection(db, userId, "wallets").doc(wid);
        const wSnap = await tx.get(wRef);
        if (!wSnap.exists) {
          throw new AppHttpError(
            "Selected wallet was not found.",
            404,
            "NOT_FOUND"
          );
        }
        walletCache.set(wid, { ref: wRef, row: wSnap.data() as WalletRow });
      }

      if (input.budget_id) {
        const bSnap = await tx.get(
          userCollection(db, userId, "budgets").doc(input.budget_id)
        );
        if (!bSnap.exists) {
          throw new AppHttpError(
            "Selected budget was not found.",
            404,
            "NOT_FOUND"
          );
        }
      }

      const docRef = txCol.doc();
      const row: TransactionRow = {
        id: docRef.id,
        user_id: userId,
        wallet_id: input.wallet_id ?? null,
        destination_wallet_id:
          input.type === "transfer" ? (input.destination_wallet_id ?? null) : null,
        budget_id: input.budget_id ?? null,
        category_id: input.category_id ?? null,
        type: input.type,
        status: input.status,
        amount_minor: input.amount_minor,
        currency: input.currency.toUpperCase(),
        category_name: cleanCategory,
        payment_method: input.payment_method,
        merchant_or_title: cleanTitle,
        notes: cleanNotes,
        source_module: input.source_module,
        source_id: input.source_id ?? null,
        receipt_path: input.receipt_path ?? null,
        occurred_at: input.occurred_at ?? now,
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      };

      tx.set(docRef, row);

      if (idempotencyKey) {
        tx.set(
          idempotencyDoc(db, userId, `transactions:${idempotencyKey}`),
          {
            entityCollection: "transactions",
            entityId: row.id,
            created_at: now,
          }
        );
      }

      const deltas = computeTransactionWalletDeltas(row);
      for (const [wid, delta] of deltas.entries()) {
        if (delta === 0) continue;
        const entry = walletCache.get(wid);
        if (entry) {
          tx.update(entry.ref, {
            current_balance_minor: addMinor(
              entry.row.current_balance_minor,
              delta
            ),
            updated_at: now,
          });
        }
      }

      return { transaction: row, deduplicated: false };
    });

    if (!outcome.deduplicated) {
      await recordAuditLog({
        userId,
        action: "finance.transaction_created",
        entityType: "transaction",
        entityId: outcome.transaction.id,
        metadata: {
          type: outcome.transaction.type,
          status: outcome.transaction.status,
          amount_minor: outcome.transaction.amount_minor,
        },
      });
    }

    return outcome;
  }

  if (!isLocalHarnessAllowed()) {
    throw new AppHttpError("Database unavailable", 503);
  }

  const outcome = mutateHarnessState<{
    transaction: TransactionRow;
    deduplicated: boolean;
  }>((state) => {
    const txRows = (state.collections.transactions ??
      []) as unknown as TransactionRow[];
    const wallets = (state.collections.wallets ?? []) as unknown as WalletRow[];
    const budgets = (state.collections.budgets ?? []) as unknown as BudgetRow[];

    if (idempotencyKey) {
      const dup = txRows.find(
        (r) => r.user_id === userId && r.idempotency_key === idempotencyKey
      );
      if (dup) {
        return { transaction: dup, deduplicated: true };
      }
    }

    if (
      input.wallet_id &&
      !wallets.some((w) => w.id === input.wallet_id && w.user_id === userId)
    ) {
      throw new AppHttpError("Selected wallet was not found.", 404, "NOT_FOUND");
    }
    if (
      input.destination_wallet_id &&
      !wallets.some(
        (w) => w.id === input.destination_wallet_id && w.user_id === userId
      )
    ) {
      throw new AppHttpError(
        "Destination wallet was not found.",
        404,
        "NOT_FOUND"
      );
    }
    if (
      input.budget_id &&
      !budgets.some((b) => b.id === input.budget_id && b.user_id === userId)
    ) {
      throw new AppHttpError("Selected budget was not found.", 404, "NOT_FOUND");
    }

    const row: TransactionRow = {
      id: crypto.randomUUID(),
      user_id: userId,
      wallet_id: input.wallet_id ?? null,
      destination_wallet_id:
        input.type === "transfer" ? (input.destination_wallet_id ?? null) : null,
      budget_id: input.budget_id ?? null,
      category_id: input.category_id ?? null,
      type: input.type,
      status: input.status,
      amount_minor: input.amount_minor,
      currency: input.currency.toUpperCase(),
      category_name: cleanCategory,
      payment_method: input.payment_method,
      merchant_or_title: cleanTitle,
      notes: cleanNotes,
      source_module: input.source_module,
      source_id: input.source_id ?? null,
      receipt_path: input.receipt_path ?? null,
      occurred_at: input.occurred_at ?? now,
      idempotency_key: idempotencyKey ?? null,
      created_at: now,
      updated_at: now,
    };

    state.collections.transactions = [...txRows, row] as unknown as Array<
      Record<string, unknown>
    >;

    const deltas = computeTransactionWalletDeltas(row);
    if (deltas.size > 0) {
      state.collections.wallets = wallets.map((w) => {
        if (w.user_id !== userId) return w;
        const d = deltas.get(w.id) ?? 0;
        if (d === 0) return w;
        return {
          ...w,
          current_balance_minor: addMinor(w.current_balance_minor, d),
          updated_at: now,
        };
      }) as unknown as Array<Record<string, unknown>>;
    }

    return { transaction: row, deduplicated: false };
  });

  if (!outcome.deduplicated) {
    await recordAuditLog({
      userId,
      action: "finance.transaction_created",
      entityType: "transaction",
      entityId: outcome.transaction.id,
      metadata: {
        type: outcome.transaction.type,
        status: outcome.transaction.status,
        amount_minor: outcome.transaction.amount_minor,
      },
    });
  }

  return outcome;
}

export async function updateTransaction(
  userId: string,
  txId: string,
  patch: Partial<{
    wallet_id: string | null;
    destination_wallet_id: string | null;
    budget_id: string | null;
    type: TransactionType;
    status: TransactionStatus;
    amount_minor: number;
    currency: string;
    category_name: string;
    payment_method: string;
    merchant_or_title: string;
    notes: string;
    receipt_path: string | null;
    occurred_at: string;
    expected_updated_at?: string;
  }>,
  idempotencyKey?: string | null
): Promise<TransactionRow> {
  const { expected_updated_at: expectedUpdatedAt, ...cleanPatchInput } = patch;
  const now = new Date().toISOString();
  if (patch.receipt_path !== undefined) {
    assertOwnedReceiptPath(userId, patch.receipt_path);
  }

  const mergeRow = (existing: TransactionRow): TransactionRow => {
    const nextType = patch.type ?? existing.type;
    const nextWalletId =
      patch.wallet_id !== undefined ? patch.wallet_id : existing.wallet_id;
    const nextDestWalletId =
      nextType === "transfer"
        ? patch.destination_wallet_id !== undefined
          ? patch.destination_wallet_id
          : (existing.destination_wallet_id ?? null)
        : null;
    if (nextType === "transfer") {
      if (!nextWalletId || !nextDestWalletId) {
        throw new AppHttpError(
          "Source and destination wallets are required for transfers.",
          422,
          "INVALID_TRANSFER"
        );
      }
      if (nextWalletId === nextDestWalletId) {
        throw new AppHttpError(
          "Cannot transfer to the same wallet.",
          422,
          "SAME_WALLET_TRANSFER"
        );
      }
    }
    return {
      ...existing,
      wallet_id: nextWalletId,
      destination_wallet_id: nextDestWalletId,
      budget_id:
        patch.budget_id !== undefined ? patch.budget_id : existing.budget_id,
      type: nextType,
      status: patch.status ?? existing.status,
      amount_minor: patch.amount_minor ?? existing.amount_minor,
      currency: patch.currency?.toUpperCase() ?? existing.currency,
      category_name:
        patch.category_name !== undefined
          ? sanitizePlainText(patch.category_name, 60)
          : existing.category_name,
      payment_method: patch.payment_method ?? existing.payment_method,
      merchant_or_title:
        patch.merchant_or_title !== undefined
          ? sanitizePlainText(patch.merchant_or_title, 140)
          : existing.merchant_or_title,
      notes:
        patch.notes !== undefined
          ? sanitizePlainText(patch.notes, 1000)
          : existing.notes,
      receipt_path:
        patch.receipt_path !== undefined
          ? patch.receipt_path
          : existing.receipt_path,
      occurred_at: patch.occurred_at ?? existing.occurred_at,
      updated_at: now,
    };
  };

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);

    const updated = await db.runTransaction(async (tx) => {
      const idem = await readIdempotencyRecord(
        tx,
        db,
        userId,
        `transactions:patch:${txId}`,
        idempotencyKey
      );
      if (idem?.response) {
        const cached = idem.response as TransactionRow;
        return { existing: cached, nextRow: cached, deduplicated: true };
      }
      const txRef = userCollection(db, userId, "transactions").doc(txId);
      const txSnap = await tx.get(txRef);
      if (!txSnap.exists) {
        throw new AppHttpError("Transaction not found.", 404, "NOT_FOUND");
      }
      const existing = txSnap.data() as TransactionRow;
      if (expectedUpdatedAt && existing.updated_at !== expectedUpdatedAt) {
        throw new AppHttpError(
          "Transaction changed on another device. Wallet balances were not modified.",
          409,
          "EDIT_CONFLICT",
          undefined,
          {
            serverVersion: existing as unknown as Record<string, unknown>,
            clientPatch: cleanPatchInput as Record<string, unknown>,
            changedFields: computeChangedFields(
              existing as unknown as Record<string, unknown>,
              cleanPatchInput as Record<string, unknown>
            ),
          }
        );
      }
      const nextRow = mergeRow(existing);

      // Validate referenced wallet/budget existence strictly inside transaction (FIX-009).
      const prevDeltas = computeTransactionWalletDeltas(existing);
      const nextDeltas = computeTransactionWalletDeltas(nextRow);
      const netDiff = new Map<string, number>();
      for (const [wid, d] of prevDeltas.entries()) {
        netDiff.set(wid, (netDiff.get(wid) ?? 0) - d);
      }
      for (const [wid, d] of nextDeltas.entries()) {
        netDiff.set(wid, (netDiff.get(wid) ?? 0) + d);
      }

      const walletsToVerify = new Set<string>(netDiff.keys());
      if (patch.wallet_id) walletsToVerify.add(patch.wallet_id);
      if (patch.destination_wallet_id) {
        walletsToVerify.add(patch.destination_wallet_id);
      }

      const walletDocs = new Map<
        string,
        { ref: FirebaseFirestore.DocumentReference; row: WalletRow }
      >();
      for (const wid of walletsToVerify) {
        const wRef = userCollection(db, userId, "wallets").doc(wid);
        const wSnap = await tx.get(wRef);
        if (!wSnap.exists) {
          throw new AppHttpError(
            "Referenced wallet was not found.",
            404,
            "NOT_FOUND"
          );
        }
        walletDocs.set(wid, { ref: wRef, row: wSnap.data() as WalletRow });
      }

      if (patch.budget_id) {
        const bSnap = await tx.get(
          userCollection(db, userId, "budgets").doc(patch.budget_id)
        );
        if (!bSnap.exists) {
          throw new AppHttpError(
            "Referenced budget was not found.",
            404,
            "NOT_FOUND"
          );
        }
      }

      for (const [wid, diff] of netDiff.entries()) {
        if (diff === 0) continue;
        const entry = walletDocs.get(wid);
        if (entry) {
          tx.update(entry.ref, {
            current_balance_minor: addMinor(
              entry.row.current_balance_minor,
              diff
            ),
            updated_at: now,
          });
        }
      }

      tx.set(txRef, nextRow);
      writeIdempotencyRecord(
        tx,
        db,
        userId,
        `transactions:patch:${txId}`,
        "PATCH",
        "transactions",
        txId,
        idempotencyKey,
        nextRow
      );
      return { existing, nextRow, deduplicated: false };
    });

    if (updated.deduplicated) {
      return updated.nextRow;
    }

    await recordAuditLog({
      userId,
      action: "finance.transaction_updated",
      entityType: "transaction",
      entityId: txId,
      metadata: {
        previous_amount_minor: updated.existing.amount_minor,
        next_amount_minor: updated.nextRow.amount_minor,
        status: updated.nextRow.status,
      },
    });
    return updated.nextRow;
  }

  if (!isLocalHarnessAllowed()) {
    throw new AppHttpError("Database unavailable", 503);
  }

  const updated = mutateHarnessState<{
    existing: TransactionRow;
    nextRow: TransactionRow;
  }>((state) => {
    const txRows = (state.collections.transactions ??
      []) as unknown as TransactionRow[];
    const wallets = (state.collections.wallets ?? []) as unknown as WalletRow[];
    const budgets = (state.collections.budgets ?? []) as unknown as BudgetRow[];

    const existing = txRows.find((r) => r.id === txId && r.user_id === userId);
    if (!existing) {
      throw new AppHttpError("Transaction not found.", 404, "NOT_FOUND");
    }
    if (expectedUpdatedAt && existing.updated_at !== expectedUpdatedAt) {
      throw new AppHttpError(
        "Transaction changed on another device. Wallet balances were not modified.",
        409,
        "EDIT_CONFLICT",
        undefined,
        {
          serverVersion: existing as unknown as Record<string, unknown>,
          clientPatch: cleanPatchInput as Record<string, unknown>,
          changedFields: computeChangedFields(
            existing as unknown as Record<string, unknown>,
            cleanPatchInput as Record<string, unknown>
          ),
        }
      );
    }
    const nextRow = mergeRow(existing);

    if (
      patch.wallet_id &&
      !wallets.some((w) => w.id === patch.wallet_id && w.user_id === userId)
    ) {
      throw new AppHttpError("Referenced wallet was not found.", 404, "NOT_FOUND");
    }
    if (
      patch.destination_wallet_id &&
      !wallets.some(
        (w) => w.id === patch.destination_wallet_id && w.user_id === userId
      )
    ) {
      throw new AppHttpError(
        "Destination wallet was not found.",
        404,
        "NOT_FOUND"
      );
    }
    if (
      patch.budget_id &&
      !budgets.some((b) => b.id === patch.budget_id && b.user_id === userId)
    ) {
      throw new AppHttpError("Referenced budget was not found.", 404, "NOT_FOUND");
    }

    const prevDeltas = computeTransactionWalletDeltas(existing);
    const nextDeltas = computeTransactionWalletDeltas(nextRow);
    const netDiff = new Map<string, number>();
    for (const [wid, d] of prevDeltas.entries()) {
      netDiff.set(wid, (netDiff.get(wid) ?? 0) - d);
    }
    for (const [wid, d] of nextDeltas.entries()) {
      netDiff.set(wid, (netDiff.get(wid) ?? 0) + d);
    }

    for (const wid of netDiff.keys()) {
      if (
        (netDiff.get(wid) ?? 0) !== 0 &&
        !wallets.some((w) => w.id === wid && w.user_id === userId)
      ) {
        throw new AppHttpError("Referenced wallet was not found.", 404, "NOT_FOUND");
      }
    }

    state.collections.transactions = txRows.map((r) =>
      r.id === txId && r.user_id === userId ? nextRow : r
    ) as unknown as Array<Record<string, unknown>>;
    state.collections.wallets = wallets.map((w) => {
      if (w.user_id !== userId) return w;
      const diff = netDiff.get(w.id) ?? 0;
      if (diff === 0) return w;
      return {
        ...w,
        current_balance_minor: addMinor(w.current_balance_minor, diff),
        updated_at: now,
      };
    }) as unknown as Array<Record<string, unknown>>;

    return { existing, nextRow };
  });

  await recordAuditLog({
    userId,
    action: "finance.transaction_updated",
    entityType: "transaction",
    entityId: txId,
    metadata: {
      previous_amount_minor: updated.existing.amount_minor,
      next_amount_minor: updated.nextRow.amount_minor,
      status: updated.nextRow.status,
    },
  });

  return updated.nextRow;
}

export async function deleteTransaction(
  userId: string,
  txId: string,
  idempotencyKey?: string | null
): Promise<void> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const now = new Date().toISOString();

    const deleted = await db.runTransaction(async (tx) => {
      const idem = await readIdempotencyRecord(
        tx,
        db,
        userId,
        `transactions:delete:${txId}`,
        idempotencyKey
      );
      if (idem) return null;
      const txRef = userCollection(db, userId, "transactions").doc(txId);
      const txSnap = await tx.get(txRef);
      if (!txSnap.exists) {
        throw new AppHttpError("Transaction not found.", 404, "NOT_FOUND");
      }
      const existing = txSnap.data() as TransactionRow;
      const deltas = computeTransactionWalletDeltas(existing);

      for (const [wid, delta] of deltas.entries()) {
        if (delta === 0) continue;
        const wRef = userCollection(db, userId, "wallets").doc(wid);
        const wSnap = await tx.get(wRef);
        if (wSnap.exists) {
          const w = wSnap.data() as WalletRow;
          tx.update(wRef, {
            current_balance_minor: addMinor(w.current_balance_minor, -delta),
            updated_at: now,
          });
        }
      }
      tx.delete(txRef);
      writeIdempotencyRecord(
        tx,
        db,
        userId,
        `transactions:delete:${txId}`,
        "DELETE",
        "transactions",
        txId,
        idempotencyKey,
        { deleted: true }
      );
      return existing;
    });

    if (!deleted) return;
    await tryDeleteFirebaseReceiptFile(userId, deleted.receipt_path);

    await recordAuditLog({
      userId,
      action: "finance.transaction_deleted",
      entityType: "transaction",
      entityId: txId,
    });
    return;
  }

  if (!isLocalHarnessAllowed()) {
    throw new AppHttpError("Database unavailable", 503);
  }

  const deleted = mutateHarnessState<TransactionRow>((state) => {
    const txRows = (state.collections.transactions ??
      []) as unknown as TransactionRow[];
    const wallets = (state.collections.wallets ?? []) as unknown as WalletRow[];
    const existing = txRows.find((r) => r.id === txId && r.user_id === userId);
    if (!existing) {
      throw new AppHttpError("Transaction not found.", 404, "NOT_FOUND");
    }
    const deltas = computeTransactionWalletDeltas(existing);
    state.collections.transactions = txRows.filter(
      (r) => !(r.id === txId && r.user_id === userId)
    ) as unknown as Array<Record<string, unknown>>;
    if (deltas.size > 0) {
      const now = new Date().toISOString();
      state.collections.wallets = wallets.map((w) => {
        if (w.user_id !== userId) return w;
        const d = deltas.get(w.id) ?? 0;
        if (d === 0) return w;
        return {
          ...w,
          current_balance_minor: addMinor(w.current_balance_minor, -d),
          updated_at: now,
        };
      }) as unknown as Array<Record<string, unknown>>;
    }
    return existing;
  });

  tryDeleteLocalReceiptFile(userId, deleted.receipt_path);

  await recordAuditLog({
    userId,
    action: "finance.transaction_deleted",
    entityType: "transaction",
    entityId: txId,
  });
}

export async function listRecurringTransactions(
  userId: string
): Promise<RecurringTransactionRow[]> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const snap = await userCollection(db, userId, "recurring_transactions")
      .orderBy("next_run_at", "asc")
      .get();
    return snap.docs.map((d) => d.data()) as RecurringTransactionRow[];
  }
  if (!isLocalHarnessAllowed()) return [];
  return getHarnessCollection<RecurringTransactionRow>(
    "recurring_transactions",
    userId
  );
}

export async function createRecurringTransaction(
  userId: string,
  input: {
    wallet_id?: string | null;
    budget_id?: string | null;
    type: "income" | "expense";
    amount_minor: number;
    currency: string;
    title: string;
    category_name: string;
    rrule_text: string;
    timezone: string;
    next_run_at: string;
  },
  idempotencyKey?: string | null
): Promise<RecurringTransactionRow> {
  const now = new Date().toISOString();
  const cleanTitle = sanitizePlainText(input.title, 120);

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const { row } = await runIdempotentCreate<RecurringTransactionRow>(db, {
      userId,
      collectionName: "recurring_transactions",
      idempotencyKey,
      buildRow: (docId) => ({
        id: docId,
        user_id: userId,
        wallet_id: input.wallet_id ?? null,
        budget_id: input.budget_id ?? null,
        type: input.type,
        amount_minor: input.amount_minor,
        currency: input.currency.toUpperCase(),
        title: cleanTitle,
        category_name: sanitizePlainText(input.category_name, 60),
        rrule_text: input.rrule_text,
        timezone: input.timezone,
        next_run_at: input.next_run_at,
        is_active: true,
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      }),
    });
    return row;
  }

  if (!isLocalHarnessAllowed()) {
    throw new AppHttpError("Database unavailable", 503);
  }

  return mutateHarnessCollection<RecurringTransactionRow>(
    "recurring_transactions",
    userId,
    (allRows, userRows) => {
      if (idempotencyKey) {
        const dup = userRows.find((r) => r.idempotency_key === idempotencyKey);
        if (dup) return { nextRows: allRows, result: dup };
      }
      const row: RecurringTransactionRow = {
        id: crypto.randomUUID(),
        user_id: userId,
        wallet_id: input.wallet_id ?? null,
        budget_id: input.budget_id ?? null,
        type: input.type,
        amount_minor: input.amount_minor,
        currency: input.currency.toUpperCase(),
        title: cleanTitle,
        category_name: sanitizePlainText(input.category_name, 60),
        rrule_text: input.rrule_text,
        timezone: input.timezone,
        next_run_at: input.next_run_at,
        is_active: true,
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      };
      return { nextRows: [...allRows, row], result: row };
    }
  ) as RecurringTransactionRow;
}

export async function toggleRecurringTransaction(
  userId: string,
  id: string,
  isActive: boolean
): Promise<RecurringTransactionRow> {
  const now = new Date().toISOString();
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const ref = userCollection(db, userId, "recurring_transactions").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new AppHttpError("Recurring rule not found", 404);
    }
    const next = {
      ...(snap.data() as RecurringTransactionRow),
      is_active: isActive,
      updated_at: now,
    };
    await ref.set(next);
    return next;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const updated = mutateHarnessCollection<RecurringTransactionRow>(
    "recurring_transactions",
    userId,
    (allRows) => {
      let found: RecurringTransactionRow | null = null;
      const nextRows = allRows.map((r) => {
        if (r.id === id && r.user_id === userId) {
          found = { ...r, is_active: isActive, updated_at: now };
          return found;
        }
        return r;
      });
      return { nextRows, result: found };
    }
  ) as RecurringTransactionRow | null;
  if (!updated) throw new AppHttpError("Recurring rule not found", 404);
  return updated;
}

export async function getRecurringTransactionById(
  userId: string,
  id: string
): Promise<RecurringTransactionRow | null> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const snap = await userCollection(db, userId, "recurring_transactions")
      .doc(id)
      .get();
    return snap.exists ? (snap.data() as RecurringTransactionRow) : null;
  }
  if (!isLocalHarnessAllowed()) return null;
  return (
    getHarnessCollection<RecurringTransactionRow>(
      "recurring_transactions",
      userId
    ).find((r) => r.id === id) ?? null
  );
}

export async function updateRecurringTransaction(
  userId: string,
  id: string,
  patch: Partial<{
    wallet_id: string | null;
    budget_id: string | null;
    type: "income" | "expense";
    amount_minor: number;
    currency: string;
    title: string;
    category_name: string;
    rrule_text: string;
    timezone: string;
    next_run_at: string;
    is_active: boolean;
  }>
): Promise<RecurringTransactionRow> {
  const now = new Date().toISOString();
  const cleanTitle =
    patch.title !== undefined ? sanitizePlainText(patch.title, 120) : undefined;
  const cleanCat =
    patch.category_name !== undefined
      ? sanitizePlainText(patch.category_name, 60)
      : undefined;

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const ref = userCollection(db, userId, "recurring_transactions").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new AppHttpError("Recurring rule not found", 404, "NOT_FOUND");
    }
    const cur = snap.data() as RecurringTransactionRow;
    const next: RecurringTransactionRow = {
      ...cur,
      ...patch,
      ...(cleanTitle !== undefined ? { title: cleanTitle } : {}),
      ...(cleanCat !== undefined ? { category_name: cleanCat } : {}),
      ...(patch.currency !== undefined
        ? { currency: patch.currency.toUpperCase() }
        : {}),
      updated_at: now,
    };
    await ref.set(next);
    return next;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const updated = mutateHarnessCollection<RecurringTransactionRow>(
    "recurring_transactions",
    userId,
    (allRows) => {
      let found: RecurringTransactionRow | null = null;
      const nextRows = allRows.map((r) => {
        if (r.id === id && r.user_id === userId) {
          found = {
            ...r,
            ...patch,
            ...(cleanTitle !== undefined ? { title: cleanTitle } : {}),
            ...(cleanCat !== undefined ? { category_name: cleanCat } : {}),
            ...(patch.currency !== undefined
              ? { currency: patch.currency.toUpperCase() }
              : {}),
            updated_at: now,
          };
          return found;
        }
        return r;
      });
      return { nextRows, result: found };
    }
  ) as RecurringTransactionRow | null;
  if (!updated) throw new AppHttpError("Recurring rule not found", 404, "NOT_FOUND");
  return updated;
}

export async function deleteRecurringTransaction(
  userId: string,
  id: string
): Promise<void> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const ref = userCollection(db, userId, "recurring_transactions").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new AppHttpError("Recurring rule not found", 404, "NOT_FOUND");
    }
    await ref.delete();
    return;
  }
  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const removed = mutateHarnessCollection<RecurringTransactionRow>(
    "recurring_transactions",
    userId,
    (allRows) => {
      const exists = allRows.some((r) => r.id === id && r.user_id === userId);
      if (!exists) return { nextRows: allRows, result: false };
      return {
        nextRows: allRows.filter((r) => !(r.id === id && r.user_id === userId)),
        result: true,
      };
    }
  ) as boolean;
  if (!removed) throw new AppHttpError("Recurring rule not found", 404, "NOT_FOUND");
}
