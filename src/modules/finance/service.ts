import crypto from "node:crypto";
import { isFirebaseConfigured, isLocalHarnessAllowed } from "@/lib/env";
import { getAdminDb } from "@/lib/firebase/admin";
import {
  idempotencyDoc,
  runIdempotentCreate,
  userCollection,
} from "@/lib/firebase/firestore";
import { addMinor, subtractMinor, sumMinor } from "@/lib/money";
import { recordAuditLog } from "@/lib/security/audit";
import { AppHttpError, sanitizePlainText } from "@/lib/security/sanitize";
import {
  getHarnessCollection,
  mutateHarnessCollection,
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
  return 0;
}

/**
 * Aggregates budget metrics separating actual spend from reserved and planned items.
 */
export function computeBudgetSnapshot(
  budget: BudgetRow,
  transactions: readonly TransactionRow[]
): BudgetSummarySnapshot {
  const scoped = transactions.filter((t) => t.budget_id === budget.id);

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
    await ref.delete();
    return;
  }
  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const removed = mutateHarnessCollection<WalletRow>(
    "wallets",
    userId,
    (allRows) => {
      const exists = allRows.some(
        (w) => w.id === walletId && w.user_id === userId
      );
      if (!exists) return { nextRows: allRows, result: false };
      return {
        nextRows: allRows.filter((w) => !(w.id === walletId && w.user_id === userId)),
        result: true,
      };
    }
  ) as boolean;
  if (!removed) throw new AppHttpError("Wallet not found", 404, "NOT_FOUND");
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
    const catsSnap = await userCollection(db, userId, "budget_categories")
      .where("budget_id", "==", budgetId)
      .get();
    const batch = db.batch();
    catsSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(ref);
    await batch.commit();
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
  mutateHarnessCollection<BudgetCategoryRow>(
    "budget_categories",
    userId,
    (allRows) => ({
      nextRows: allRows.filter(
        (c) => !(c.budget_id === budgetId && c.user_id === userId)
      ),
      result: true,
    })
  );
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

async function adjustHarnessWalletBalance(
  userId: string,
  walletId: string | null | undefined,
  deltaMinor: number
): Promise<void> {
  if (!walletId || deltaMinor === 0 || !isLocalHarnessAllowed()) return;
  mutateHarnessCollection<WalletRow>("wallets", userId, (allRows) => {
    const nextRows = allRows.map((w) => {
      if (w.id === walletId && w.user_id === userId) {
        return {
          ...w,
          current_balance_minor: addMinor(w.current_balance_minor, deltaMinor),
          updated_at: new Date().toISOString(),
        };
      }
      return w;
    });
    return { nextRows, result: true };
  });
}

export async function createTransaction(
  userId: string,
  input: {
    wallet_id?: string | null;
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

      let walletSnapData: WalletRow | null = null;
      const walletRef = input.wallet_id
        ? userCollection(db, userId, "wallets").doc(input.wallet_id)
        : null;
      if (walletRef) {
        const wSnap = await tx.get(walletRef);
        if (!wSnap.exists) {
          throw new AppHttpError("Selected wallet was not found.", 404, "NOT_FOUND");
        }
        walletSnapData = wSnap.data() as WalletRow;
      }

      if (input.budget_id) {
        const bSnap = await tx.get(
          userCollection(db, userId, "budgets").doc(input.budget_id)
        );
        if (!bSnap.exists) {
          throw new AppHttpError("Selected budget was not found.", 404, "NOT_FOUND");
        }
      }

      const docRef = txCol.doc();
      const row: TransactionRow = {
        id: docRef.id,
        user_id: userId,
        wallet_id: input.wallet_id ?? null,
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

      const delta = computeWalletDeltaMinor(row.type, row.status, row.amount_minor);
      if (walletRef && walletSnapData && delta !== 0) {
        tx.update(walletRef, {
          current_balance_minor: addMinor(
            walletSnapData.current_balance_minor,
            delta
          ),
          updated_at: now,
        });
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

  if (input.wallet_id) {
    const ownsWallet = getHarnessCollection<WalletRow>("wallets", userId).some(
      (w) => w.id === input.wallet_id
    );
    if (!ownsWallet) {
      throw new AppHttpError("Selected wallet was not found.", 404, "NOT_FOUND");
    }
  }
  if (input.budget_id) {
    const ownsBudget = getHarnessCollection<BudgetRow>("budgets", userId).some(
      (b) => b.id === input.budget_id
    );
    if (!ownsBudget) {
      throw new AppHttpError("Selected budget was not found.", 404, "NOT_FOUND");
    }
  }

  const outcome = mutateHarnessCollection<TransactionRow>(
    "transactions",
    userId,
    (allRows, userRows) => {
      if (idempotencyKey) {
        const dup = userRows.find((r) => r.idempotency_key === idempotencyKey);
        if (dup) {
          return {
            nextRows: allRows,
            result: { transaction: dup, deduplicated: true },
          };
        }
      }

      const row: TransactionRow = {
        id: crypto.randomUUID(),
        user_id: userId,
        wallet_id: input.wallet_id ?? null,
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
      return {
        nextRows: [...allRows, row],
        result: { transaction: row, deduplicated: false },
      };
    }
  ) as { transaction: TransactionRow; deduplicated: boolean };

  if (!outcome.deduplicated) {
    const delta = computeWalletDeltaMinor(
      outcome.transaction.type,
      outcome.transaction.status,
      outcome.transaction.amount_minor
    );
    await adjustHarnessWalletBalance(
      userId,
      outcome.transaction.wallet_id,
      delta
    );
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
  }>
): Promise<TransactionRow> {
  const now = new Date().toISOString();

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);

    const updated = await db.runTransaction(async (tx) => {
      const txRef = userCollection(db, userId, "transactions").doc(txId);
      const txSnap = await tx.get(txRef);
      if (!txSnap.exists) {
        throw new AppHttpError("Transaction not found.", 404, "NOT_FOUND");
      }
      const existing = txSnap.data() as TransactionRow;

      const nextRow: TransactionRow = {
        ...existing,
        wallet_id:
          patch.wallet_id !== undefined ? patch.wallet_id : existing.wallet_id,
        budget_id:
          patch.budget_id !== undefined ? patch.budget_id : existing.budget_id,
        type: patch.type ?? existing.type,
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

      const prevDelta = computeWalletDeltaMinor(
        existing.type,
        existing.status,
        existing.amount_minor
      );
      const nextDelta = computeWalletDeltaMinor(
        nextRow.type,
        nextRow.status,
        nextRow.amount_minor
      );

      if (existing.wallet_id === nextRow.wallet_id) {
        const diff = subtractMinor(nextDelta, prevDelta);
        if (nextRow.wallet_id && diff !== 0) {
          const wRef = userCollection(db, userId, "wallets").doc(
            nextRow.wallet_id
          );
          const wSnap = await tx.get(wRef);
          if (wSnap.exists) {
            const w = wSnap.data() as WalletRow;
            tx.update(wRef, {
              current_balance_minor: addMinor(w.current_balance_minor, diff),
              updated_at: now,
            });
          }
        }
      } else {
        if (existing.wallet_id && prevDelta !== 0) {
          const oldRef = userCollection(db, userId, "wallets").doc(
            existing.wallet_id
          );
          const oldSnap = await tx.get(oldRef);
          if (oldSnap.exists) {
            const w = oldSnap.data() as WalletRow;
            tx.update(oldRef, {
              current_balance_minor: addMinor(w.current_balance_minor, -prevDelta),
              updated_at: now,
            });
          }
        }
        if (nextRow.wallet_id && nextDelta !== 0) {
          const newRef = userCollection(db, userId, "wallets").doc(
            nextRow.wallet_id
          );
          const newSnap = await tx.get(newRef);
          if (newSnap.exists) {
            const w = newSnap.data() as WalletRow;
            tx.update(newRef, {
              current_balance_minor: addMinor(w.current_balance_minor, nextDelta),
              updated_at: now,
            });
          }
        }
      }

      tx.set(txRef, nextRow);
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

  const existing = await getTransactionById(userId, txId);
  if (!existing) {
    throw new AppHttpError("Transaction not found.", 404, "NOT_FOUND");
  }

  const prevDelta = computeWalletDeltaMinor(
    existing.type,
    existing.status,
    existing.amount_minor
  );

  const nextRow: TransactionRow = {
    ...existing,
    wallet_id: patch.wallet_id !== undefined ? patch.wallet_id : existing.wallet_id,
    budget_id: patch.budget_id !== undefined ? patch.budget_id : existing.budget_id,
    type: patch.type ?? existing.type,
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
      patch.receipt_path !== undefined ? patch.receipt_path : existing.receipt_path,
    occurred_at: patch.occurred_at ?? existing.occurred_at,
    updated_at: now,
  };

  if (isLocalHarnessAllowed()) {
    mutateHarnessCollection<TransactionRow>(
      "transactions",
      userId,
      (allRows) => ({
        nextRows: allRows.map((r) =>
          r.id === txId && r.user_id === userId ? nextRow : r
        ),
        result: nextRow,
      })
    );
  }

  const nextDelta = computeWalletDeltaMinor(
    nextRow.type,
    nextRow.status,
    nextRow.amount_minor
  );

  if (existing.wallet_id === nextRow.wallet_id) {
    await adjustHarnessWalletBalance(
      userId,
      nextRow.wallet_id,
      subtractMinor(nextDelta, prevDelta)
    );
  } else {
    await adjustHarnessWalletBalance(userId, existing.wallet_id, -prevDelta);
    await adjustHarnessWalletBalance(userId, nextRow.wallet_id, nextDelta);
  }

  await recordAuditLog({
    userId,
    action: "finance.transaction_updated",
    entityType: "transaction",
    entityId: txId,
    metadata: {
      previous_amount_minor: existing.amount_minor,
      next_amount_minor: nextRow.amount_minor,
      status: nextRow.status,
    },
  });

  return nextRow;
}

export async function deleteTransaction(
  userId: string,
  txId: string
): Promise<void> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const now = new Date().toISOString();

    await db.runTransaction(async (tx) => {
      const txRef = userCollection(db, userId, "transactions").doc(txId);
      const txSnap = await tx.get(txRef);
      if (!txSnap.exists) {
        throw new AppHttpError("Transaction not found.", 404, "NOT_FOUND");
      }
      const existing = txSnap.data() as TransactionRow;
      const prevDelta = computeWalletDeltaMinor(
        existing.type,
        existing.status,
        existing.amount_minor
      );

      if (existing.wallet_id && prevDelta !== 0) {
        const wRef = userCollection(db, userId, "wallets").doc(
          existing.wallet_id
        );
        const wSnap = await tx.get(wRef);
        if (wSnap.exists) {
          const w = wSnap.data() as WalletRow;
          tx.update(wRef, {
            current_balance_minor: addMinor(w.current_balance_minor, -prevDelta),
            updated_at: now,
          });
        }
      }
      tx.delete(txRef);
    });

    await recordAuditLog({
      userId,
      action: "finance.transaction_deleted",
      entityType: "transaction",
      entityId: txId,
    });
    return;
  }

  const existing = await getTransactionById(userId, txId);
  if (!existing) {
    throw new AppHttpError("Transaction not found.", 404, "NOT_FOUND");
  }

  const prevDelta = computeWalletDeltaMinor(
    existing.type,
    existing.status,
    existing.amount_minor
  );

  if (isLocalHarnessAllowed()) {
    mutateHarnessCollection<TransactionRow>(
      "transactions",
      userId,
      (allRows) => ({
        nextRows: allRows.filter((r) => !(r.id === txId && r.user_id === userId)),
        result: true,
      })
    );
  }

  await adjustHarnessWalletBalance(userId, existing.wallet_id, -prevDelta);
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
