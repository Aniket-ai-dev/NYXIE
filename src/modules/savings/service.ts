import crypto from "node:crypto";
import { isFirebaseConfigured, isLocalHarnessAllowed } from "@/lib/env";
import { getAdminDb } from "@/lib/firebase/admin";
import {
  readIdempotencyRecord,
  userCollection,
  writeIdempotencyRecord,
} from "@/lib/firebase/firestore";
import { addMinor, subtractMinor, sumMinor } from "@/lib/money";
import { recordAuditLog } from "@/lib/security/audit";
import { AppHttpError, sanitizePlainText } from "@/lib/security/sanitize";
import type { TransactionRow, WalletRow } from "@/modules/finance/types";
import {
  getHarnessCollection,
  mutateHarnessState,
} from "@/services/database/harness";
import type {
  SavingsContributionRow,
  SavingsGoalRow,
  SavingsReconciliationReport,
} from "./types";

function projectFromLedger(contributions: readonly SavingsContributionRow[]) {
  const earmarkedMinor = sumMinor(
    contributions
      .filter((c) => c.kind === "earmark" || c.kind === "earmark_reversal")
      .map((c) => c.amount_minor)
  );
  const transferredMinor = sumMinor(
    contributions
      .filter((c) => c.kind === "transfer" || c.kind === "transfer_reversal")
      .map((c) => c.amount_minor)
  );
  return { earmarkedMinor, transferredMinor };
}

export async function listSavingsGoals(userId: string): Promise<{
  goals: SavingsGoalRow[];
  contributionsByGoal: Record<string, SavingsContributionRow[]>;
  unallocatedByWallet: Record<string, number>;
}> {
  let goals: SavingsGoalRow[];
  let contributions: SavingsContributionRow[];
  let wallets: WalletRow[];

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return { goals: [], contributionsByGoal: {}, unallocatedByWallet: {} };
    const [gSnap, cSnap, wSnap] = await Promise.all([
      userCollection(db, userId, "savings_goals").orderBy("created_at", "desc").get(),
      userCollection(db, userId, "savings_contributions")
        .orderBy("created_at", "desc")
        .get(),
      userCollection(db, userId, "wallets").get(),
    ]);
    goals = gSnap.docs.map((d) => d.data() as SavingsGoalRow);
    contributions = cSnap.docs.map((d) => d.data() as SavingsContributionRow);
    wallets = wSnap.docs.map((d) => d.data() as WalletRow);
  } else if (isLocalHarnessAllowed()) {
    goals = getHarnessCollection<SavingsGoalRow>("savings_goals", userId).sort(
      (a, b) => b.created_at.localeCompare(a.created_at)
    );
    contributions = getHarnessCollection<SavingsContributionRow>(
      "savings_contributions",
      userId
    ).sort((a, b) => b.created_at.localeCompare(a.created_at));
    wallets = getHarnessCollection<WalletRow>("wallets", userId);
  } else {
    return { goals: [], contributionsByGoal: {}, unallocatedByWallet: {} };
  }

  const contributionsByGoal: Record<string, SavingsContributionRow[]> = {};
  const activeEarmarksByWallet: Record<string, number> = {};
  for (const c of contributions) {
    contributionsByGoal[c.goal_id] = [...(contributionsByGoal[c.goal_id] ?? []), c];
    if (
      (c.kind === "earmark" || c.kind === "earmark_reversal") &&
      c.source_wallet_id
    ) {
      activeEarmarksByWallet[c.source_wallet_id] = addMinor(
        activeEarmarksByWallet[c.source_wallet_id] ?? 0,
        c.amount_minor
      );
    }
  }

  const unallocatedByWallet: Record<string, number> = {};
  for (const w of wallets) {
    unallocatedByWallet[w.id] = subtractMinor(
      w.current_balance_minor,
      Math.max(0, activeEarmarksByWallet[w.id] ?? 0)
    );
  }

  return { goals, contributionsByGoal, unallocatedByWallet };
}

export async function getSavingsGoalById(
  userId: string,
  goalId: string
): Promise<SavingsGoalRow | null> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return null;
    const snap = await userCollection(db, userId, "savings_goals").doc(goalId).get();
    return snap.exists ? (snap.data() as SavingsGoalRow) : null;
  }
  if (!isLocalHarnessAllowed()) return null;
  return (
    getHarnessCollection<SavingsGoalRow>("savings_goals", userId).find(
      (g) => g.id === goalId
    ) ?? null
  );
}

export async function createSavingsGoal(
  userId: string,
  input: {
    title: string;
    category: string;
    currency: string;
    target_amount_minor: number;
    deadline_local?: string | null;
    source_wallet_id?: string | null;
    destination_wallet_id?: string | null;
  }
): Promise<SavingsGoalRow> {
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const row: SavingsGoalRow = {
    id,
    user_id: userId,
    title: sanitizePlainText(input.title, 120),
    category: sanitizePlainText(input.category, 60),
    currency: input.currency.toUpperCase(),
    target_amount_minor: input.target_amount_minor,
    earmarked_minor: 0,
    transferred_minor: 0,
    deadline_local: input.deadline_local ?? null,
    source_wallet_id: input.source_wallet_id ?? null,
    destination_wallet_id: input.destination_wallet_id ?? null,
    status: "active",
    created_at: now,
    updated_at: now,
  };

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    await userCollection(db, userId, "savings_goals").doc(id).set(row);
    return row;
  }
  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  mutateHarnessState((state) => {
    const existing = (state.collections.savings_goals ?? []) as unknown as SavingsGoalRow[];
    state.collections.savings_goals = [
      ...existing,
      row,
    ] as unknown as Array<Record<string, unknown>>;
  });
  return row;
}

export interface ContributeSavingsInput {
  kind: "earmark" | "earmark_reversal" | "transfer";
  amount_minor: number;
  source_wallet_id?: string | null;
  destination_wallet_id?: string | null;
  reverses_contribution_id?: string | null;
  note?: string;
  confirm_transfer?: boolean;
  confirm_overdraft?: boolean;
}

/**
 * Atomic savings contribution:
 * - `earmark` / `earmark_reversal`: virtual allocation only (zero wallet balance change).
 * - `transfer`: requires explicit `confirm_transfer`, validates wallets inside
 *   `db.runTransaction` (ALL reads before ALL writes), rechecks overdraft on EVERY
 *   retry (`409 OVERDRAFT_CONFIRM_REQUIRED`), updates both wallets atomically,
 *   creates ONE actual transfer tx (`source_module: "savings"`, `source_id: contributionId`),
 *   and updates the cached goal projection from the immutable ledger.
 */
export async function contributeToSavingsGoal(
  userId: string,
  goalId: string,
  input: ContributeSavingsInput,
  idempotencyKey?: string | null
): Promise<{
  goal: SavingsGoalRow;
  contribution: SavingsContributionRow;
  transaction: TransactionRow | null;
  deduplicated: boolean;
}> {
  if (input.kind === "transfer" && !input.confirm_transfer) {
    throw new AppHttpError(
      "Explicit transfer confirmation is required before moving money between wallets.",
      409,
      "TRANSFER_CONFIRM_REQUIRED"
    );
  }

  const now = new Date().toISOString();
  const note = sanitizePlainText(input.note ?? "", 300);

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);

    const outcome = await db.runTransaction(async (tx) => {
      // === PHASE 1: ALL READS STRICTLY BEFORE WRITES ===
      const idem = await readIdempotencyRecord(
        tx,
        db,
        userId,
        `savings:contribute:${goalId}`,
        idempotencyKey
      );
      if (idem?.response) {
        return {
          ...(idem.response as {
            goal: SavingsGoalRow;
            contribution: SavingsContributionRow;
            transaction: TransactionRow | null;
          }),
          deduplicated: true,
        };
      }

      const goalRef = userCollection(db, userId, "savings_goals").doc(goalId);
      const goalSnap = await tx.get(goalRef);
      if (!goalSnap.exists) {
        throw new AppHttpError("Savings goal not found.", 404, "NOT_FOUND");
      }
      const goal = goalSnap.data() as SavingsGoalRow;

      let sourceWallet: { ref: FirebaseFirestore.DocumentReference; row: WalletRow } | null = null;
      let destWallet: { ref: FirebaseFirestore.DocumentReference; row: WalletRow } | null = null;

      if (input.kind === "transfer") {
        const srcId = input.source_wallet_id ?? goal.source_wallet_id;
        const dstId = input.destination_wallet_id ?? goal.destination_wallet_id;
        if (!srcId || !dstId) {
          throw new AppHttpError(
            "Both source and destination wallets are required for savings transfers.",
            422,
            "MISSING_WALLET"
          );
        }
        if (srcId === dstId) {
          throw new AppHttpError(
            "Cannot transfer between the same wallet.",
            422,
            "SAME_WALLET_TRANSFER"
          );
        }
        const srcRef = userCollection(db, userId, "wallets").doc(srcId);
        const dstRef = userCollection(db, userId, "wallets").doc(dstId);
        const [srcSnap, dstSnap] = await Promise.all([tx.get(srcRef), tx.get(dstRef)]);
        if (!srcSnap.exists || !dstSnap.exists) {
          throw new AppHttpError("Referenced wallet not found.", 404, "NOT_FOUND");
        }
        const srcRow = srcSnap.data() as WalletRow;
        const dstRow = dstSnap.data() as WalletRow;
        if (srcRow.is_archived || dstRow.is_archived) {
          throw new AppHttpError(
            "Cannot transfer using an archived wallet.",
            409,
            "WALLET_ARCHIVED"
          );
        }
        if (srcRow.currency !== goal.currency || dstRow.currency !== goal.currency) {
          throw new AppHttpError(
            "Wallet currencies must match the savings goal currency.",
            422,
            "CURRENCY_MISMATCH"
          );
        }
        const nextSrcBal = subtractMinor(srcRow.current_balance_minor, input.amount_minor);
        if (nextSrcBal < 0 && !input.confirm_overdraft) {
          throw new AppHttpError(
            "This transfer would overdraw the source wallet. Confirm to proceed.",
            409,
            "OVERDRAFT_CONFIRM_REQUIRED",
            undefined,
            {
              currentBalanceMinor: srcRow.current_balance_minor,
              projectedBalanceMinor: nextSrcBal,
            }
          );
        }
        sourceWallet = { ref: srcRef, row: srcRow };
        destWallet = { ref: dstRef, row: dstRow };
      }

      // === PHASE 2: ALL WRITES ===
      const contributionId = userCollection(db, userId, "savings_contributions").doc().id;
      const contribRef = userCollection(db, userId, "savings_contributions").doc(contributionId);

      let linkedTx: TransactionRow | null = null;
      if (input.kind === "transfer" && sourceWallet && destWallet) {
        const txRef = userCollection(db, userId, "transactions").doc();
        linkedTx = {
          id: txRef.id,
          user_id: userId,
          wallet_id: sourceWallet.row.id,
          destination_wallet_id: destWallet.row.id,
          budget_id: null,
          category_id: null,
          type: "transfer",
          status: "actual",
          amount_minor: input.amount_minor,
          currency: goal.currency,
          category_name: "Savings Transfer",
          payment_method: "transfer",
          merchant_or_title: `Savings: ${goal.title}`,
          notes: note,
          source_module: "savings",
          source_id: contributionId,
          receipt_path: null,
          occurred_at: now,
          idempotency_key: idempotencyKey ?? null,
          created_at: now,
          updated_at: now,
        };
        tx.set(txRef, linkedTx);
        tx.update(sourceWallet.ref, {
          current_balance_minor: subtractMinor(
            sourceWallet.row.current_balance_minor,
            input.amount_minor
          ),
          updated_at: now,
        });
        tx.update(destWallet.ref, {
          current_balance_minor: addMinor(
            destWallet.row.current_balance_minor,
            input.amount_minor
          ),
          updated_at: now,
        });
      }

      const signedAmount =
        input.kind === "earmark_reversal" ? -input.amount_minor : input.amount_minor;
      const contribution: SavingsContributionRow = {
        id: contributionId,
        user_id: userId,
        goal_id: goalId,
        kind: input.kind,
        amount_minor: signedAmount,
        currency: goal.currency,
        source_wallet_id:
          input.kind === "transfer"
            ? (sourceWallet?.row.id ?? null)
            : (input.source_wallet_id ?? goal.source_wallet_id ?? null),
        destination_wallet_id:
          input.kind === "transfer" ? (destWallet?.row.id ?? null) : null,
        linked_transaction_id: linkedTx?.id ?? null,
        reverses_contribution_id: input.reverses_contribution_id ?? null,
        note,
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
      };
      tx.set(contribRef, contribution);

      const nextEarmarked =
        input.kind === "earmark" || input.kind === "earmark_reversal"
          ? Math.max(0, addMinor(goal.earmarked_minor, signedAmount))
          : goal.earmarked_minor;
      const nextTransferred =
        input.kind === "transfer"
          ? addMinor(goal.transferred_minor, signedAmount)
          : goal.transferred_minor;
      const nextStatus =
        addMinor(nextEarmarked, nextTransferred) >= goal.target_amount_minor
          ? "completed"
          : goal.status;

      const nextGoal: SavingsGoalRow = {
        ...goal,
        earmarked_minor: nextEarmarked,
        transferred_minor: nextTransferred,
        status: nextStatus,
        updated_at: now,
      };
      tx.set(goalRef, nextGoal);

      const result = { goal: nextGoal, contribution, transaction: linkedTx };
      writeIdempotencyRecord(
        tx,
        db,
        userId,
        `savings:contribute:${goalId}`,
        "POST",
        "savings_contributions",
        contributionId,
        idempotencyKey,
        result
      );
      return { ...result, deduplicated: false };
    });

    await recordAuditLog({
      userId,
      action: `savings.${input.kind}`,
      entityType: "savings_goal",
      entityId: goalId,
      metadata: {
        contribution_id: outcome.contribution.id,
        amount_minor: outcome.contribution.amount_minor,
        linked_transaction_id: outcome.transaction?.id ?? null,
      },
    });
    return outcome;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);

  const outcome = mutateHarnessState<{
    goal: SavingsGoalRow;
    contribution: SavingsContributionRow;
    transaction: TransactionRow | null;
    deduplicated: boolean;
  }>((state) => {
    const goals = (state.collections.savings_goals ?? []) as unknown as SavingsGoalRow[];
    const contribs = (state.collections.savings_contributions ??
      []) as unknown as SavingsContributionRow[];
    const wallets = (state.collections.wallets ?? []) as unknown as WalletRow[];
    const txs = (state.collections.transactions ?? []) as unknown as TransactionRow[];

    if (idempotencyKey) {
      const dup = contribs.find(
        (c) =>
          c.user_id === userId &&
          c.goal_id === goalId &&
          c.idempotency_key === idempotencyKey
      );
      const goal = goals.find((g) => g.user_id === userId && g.id === goalId);
      if (dup && goal) {
        const linked = dup.linked_transaction_id
          ? (txs.find((t) => t.id === dup.linked_transaction_id) ?? null)
          : null;
        return { goal, contribution: dup, transaction: linked, deduplicated: true };
      }
    }

    const goal = goals.find((g) => g.user_id === userId && g.id === goalId);
    if (!goal) throw new AppHttpError("Savings goal not found.", 404, "NOT_FOUND");

    let srcWallet: WalletRow | null = null;
    let dstWallet: WalletRow | null = null;
    if (input.kind === "transfer") {
      const srcId = input.source_wallet_id ?? goal.source_wallet_id;
      const dstId = input.destination_wallet_id ?? goal.destination_wallet_id;
      if (!srcId || !dstId) {
        throw new AppHttpError("Both wallets are required.", 422, "MISSING_WALLET");
      }
      if (srcId === dstId) {
        throw new AppHttpError(
          "Cannot transfer between the same wallet.",
          422,
          "SAME_WALLET_TRANSFER"
        );
      }
      srcWallet = wallets.find((w) => w.user_id === userId && w.id === srcId) ?? null;
      dstWallet = wallets.find((w) => w.user_id === userId && w.id === dstId) ?? null;
      if (!srcWallet || !dstWallet) {
        throw new AppHttpError("Referenced wallet not found.", 404, "NOT_FOUND");
      }
      if (srcWallet.is_archived || dstWallet.is_archived) {
        throw new AppHttpError("Wallet is archived.", 409, "WALLET_ARCHIVED");
      }
      if (srcWallet.currency !== goal.currency || dstWallet.currency !== goal.currency) {
        throw new AppHttpError("Currency mismatch.", 422, "CURRENCY_MISMATCH");
      }
      const projected = subtractMinor(srcWallet.current_balance_minor, input.amount_minor);
      if (projected < 0 && !input.confirm_overdraft) {
        throw new AppHttpError(
          "This transfer would overdraw the source wallet. Confirm to proceed.",
          409,
          "OVERDRAFT_CONFIRM_REQUIRED",
          undefined,
          {
            currentBalanceMinor: srcWallet.current_balance_minor,
            projectedBalanceMinor: projected,
          }
        );
      }
    }

    const contributionId = crypto.randomUUID();
    let linkedTx: TransactionRow | null = null;
    if (input.kind === "transfer" && srcWallet && dstWallet) {
      linkedTx = {
        id: crypto.randomUUID(),
        user_id: userId,
        wallet_id: srcWallet.id,
        destination_wallet_id: dstWallet.id,
        budget_id: null,
        category_id: null,
        type: "transfer",
        status: "actual",
        amount_minor: input.amount_minor,
        currency: goal.currency,
        category_name: "Savings Transfer",
        payment_method: "transfer",
        merchant_or_title: `Savings: ${goal.title}`,
        notes: note,
        source_module: "savings",
        source_id: contributionId,
        receipt_path: null,
        occurred_at: now,
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      };
      state.collections.transactions = [
        ...txs,
        linkedTx,
      ] as unknown as Array<Record<string, unknown>>;
      state.collections.wallets = wallets.map((w) => {
        if (w.user_id !== userId) return w;
        if (w.id === srcWallet!.id) {
          return {
            ...w,
            current_balance_minor: subtractMinor(
              w.current_balance_minor,
              input.amount_minor
            ),
            updated_at: now,
          };
        }
        if (w.id === dstWallet!.id) {
          return {
            ...w,
            current_balance_minor: addMinor(
              w.current_balance_minor,
              input.amount_minor
            ),
            updated_at: now,
          };
        }
        return w;
      }) as unknown as Array<Record<string, unknown>>;
    }

    const signedAmount =
      input.kind === "earmark_reversal" ? -input.amount_minor : input.amount_minor;
    const contribution: SavingsContributionRow = {
      id: contributionId,
      user_id: userId,
      goal_id: goalId,
      kind: input.kind,
      amount_minor: signedAmount,
      currency: goal.currency,
      source_wallet_id:
        input.kind === "transfer"
          ? (srcWallet?.id ?? null)
          : (input.source_wallet_id ?? goal.source_wallet_id ?? null),
      destination_wallet_id:
        input.kind === "transfer" ? (dstWallet?.id ?? null) : null,
      linked_transaction_id: linkedTx?.id ?? null,
      reverses_contribution_id: input.reverses_contribution_id ?? null,
      note,
      idempotency_key: idempotencyKey ?? null,
      created_at: now,
    };
    const nextContribs = [...contribs, contribution];
    state.collections.savings_contributions =
      nextContribs as unknown as Array<Record<string, unknown>>;

    const goalContribs = nextContribs.filter(
      (c) => c.user_id === userId && c.goal_id === goalId
    );
    const { earmarkedMinor, transferredMinor } = projectFromLedger(goalContribs);
    const nextGoal: SavingsGoalRow = {
      ...goal,
      earmarked_minor: Math.max(0, earmarkedMinor),
      transferred_minor: Math.max(0, transferredMinor),
      status:
        addMinor(Math.max(0, earmarkedMinor), Math.max(0, transferredMinor)) >=
        goal.target_amount_minor
          ? "completed"
          : goal.status,
      updated_at: now,
    };
    state.collections.savings_goals = goals.map((g) =>
      g.user_id === userId && g.id === goalId ? nextGoal : g
    ) as unknown as Array<Record<string, unknown>>;

    return {
      goal: nextGoal,
      contribution,
      transaction: linkedTx,
      deduplicated: false,
    };
  });

  await recordAuditLog({
    userId,
    action: `savings.${input.kind}`,
    entityType: "savings_goal",
    entityId: goalId,
    metadata: {
      contribution_id: outcome.contribution.id,
      amount_minor: outcome.contribution.amount_minor,
      linked_transaction_id: outcome.transaction?.id ?? null,
    },
  });
  return outcome;
}

/**
 * Strictly read-only reconciliation checking cached goal projection against
 * the immutable savings_contributions ledger and wallet transfer integrity.
 * Never auto-repairs discrepancies.
 */
export async function reconcileSavingsGoalReadOnly(
  userId: string,
  goalId: string
): Promise<SavingsReconciliationReport> {
  let goal: SavingsGoalRow | null = null;
  let contribs: SavingsContributionRow[] = [];
  let wallets: WalletRow[] = [];
  let txs: TransactionRow[] = [];

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const [gSnap, cSnap, wSnap, tSnap] = await Promise.all([
      userCollection(db, userId, "savings_goals").doc(goalId).get(),
      userCollection(db, userId, "savings_contributions")
        .where("goal_id", "==", goalId)
        .get(),
      userCollection(db, userId, "wallets").get(),
      userCollection(db, userId, "transactions").get(),
    ]);
    goal = gSnap.exists ? (gSnap.data() as SavingsGoalRow) : null;
    contribs = cSnap.docs.map((d) => d.data() as SavingsContributionRow);
    wallets = wSnap.docs.map((d) => d.data() as WalletRow);
    txs = tSnap.docs.map((d) => d.data() as TransactionRow);
  } else if (isLocalHarnessAllowed()) {
    goal =
      getHarnessCollection<SavingsGoalRow>("savings_goals", userId).find(
        (g) => g.id === goalId
      ) ?? null;
    contribs = getHarnessCollection<SavingsContributionRow>(
      "savings_contributions",
      userId
    ).filter((c) => c.goal_id === goalId);
    wallets = getHarnessCollection<WalletRow>("wallets", userId);
    txs = getHarnessCollection<TransactionRow>("transactions", userId);
  } else {
    throw new AppHttpError("Database unavailable", 503);
  }

  if (!goal) throw new AppHttpError("Savings goal not found.", 404, "NOT_FOUND");

  const { earmarkedMinor, transferredMinor } = projectFromLedger(contribs);
  const goalDriftMinor = addMinor(
    subtractMinor(goal.earmarked_minor, earmarkedMinor),
    subtractMinor(goal.transferred_minor, transferredMinor)
  );

  const txById = new Map(txs.map((t) => [t.id, t]));
  const orphanIds: string[] = [];
  for (const c of contribs) {
    if (c.kind === "transfer" && (!c.linked_transaction_id || !txById.has(c.linked_transaction_id))) {
      orphanIds.push(c.id);
    }
  }

  // Recompute wallet balance drift from opening + actual transactions
  let walletDriftMinor = 0;
  for (const w of wallets) {
    let expected = w.opening_balance_minor;
    for (const t of txs) {
      if (t.status !== "actual") continue;
      if (t.type === "income" && t.wallet_id === w.id) {
        expected = addMinor(expected, t.amount_minor);
      } else if (t.type === "expense" && t.wallet_id === w.id) {
        expected = subtractMinor(expected, t.amount_minor);
      } else if (t.type === "transfer") {
        if (t.wallet_id === w.id) expected = subtractMinor(expected, t.amount_minor);
        if (t.destination_wallet_id === w.id) expected = addMinor(expected, t.amount_minor);
      }
    }
    walletDriftMinor = addMinor(
      walletDriftMinor,
      Math.abs(subtractMinor(w.current_balance_minor, expected))
    );
  }

  return {
    ok: goalDriftMinor === 0 && walletDriftMinor === 0 && orphanIds.length === 0,
    goalId,
    cachedEarmarkedMinor: goal.earmarked_minor,
    ledgerEarmarkedMinor: earmarkedMinor,
    cachedTransferredMinor: goal.transferred_minor,
    ledgerTransferredMinor: transferredMinor,
    goalDriftMinor,
    walletDriftMinor,
    orphanIds,
  };
}

/**
 * Explicit user-triggered rebuild of cached savings goal projection from the
 * immutable `savings_contributions` ledger.
 */
export async function rebuildSavingsGoalProjection(
  userId: string,
  goalId: string
): Promise<{ goal: SavingsGoalRow; report: SavingsReconciliationReport }> {
  const now = new Date().toISOString();

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const updatedGoal = await db.runTransaction(async (tx) => {
      const gRef = userCollection(db, userId, "savings_goals").doc(goalId);
      const [gSnap, cSnap] = await Promise.all([
        tx.get(gRef),
        tx.get(
          userCollection(db, userId, "savings_contributions").where(
            "goal_id",
            "==",
            goalId
          )
        ),
      ]);
      if (!gSnap.exists) throw new AppHttpError("Savings goal not found.", 404, "NOT_FOUND");
      const goal = gSnap.data() as SavingsGoalRow;
      const contribs = cSnap.docs.map((d) => d.data() as SavingsContributionRow);
      const { earmarkedMinor, transferredMinor } = projectFromLedger(contribs);
      const next: SavingsGoalRow = {
        ...goal,
        earmarked_minor: Math.max(0, earmarkedMinor),
        transferred_minor: Math.max(0, transferredMinor),
        updated_at: now,
      };
      tx.set(gRef, next);
      return next;
    });
    const report = await reconcileSavingsGoalReadOnly(userId, goalId);
    return { goal: updatedGoal, report };
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const updatedGoal = mutateHarnessState<SavingsGoalRow>((state) => {
    const goals = (state.collections.savings_goals ?? []) as unknown as SavingsGoalRow[];
    const contribs = (state.collections.savings_contributions ??
      []) as unknown as SavingsContributionRow[];
    const goal = goals.find((g) => g.user_id === userId && g.id === goalId);
    if (!goal) throw new AppHttpError("Savings goal not found.", 404, "NOT_FOUND");
    const goalContribs = contribs.filter(
      (c) => c.user_id === userId && c.goal_id === goalId
    );
    const { earmarkedMinor, transferredMinor } = projectFromLedger(goalContribs);
    const next: SavingsGoalRow = {
      ...goal,
      earmarked_minor: Math.max(0, earmarkedMinor),
      transferred_minor: Math.max(0, transferredMinor),
      updated_at: now,
    };
    state.collections.savings_goals = goals.map((g) =>
      g.user_id === userId && g.id === goalId ? next : g
    ) as unknown as Array<Record<string, unknown>>;
    return next;
  });
  const report = await reconcileSavingsGoalReadOnly(userId, goalId);
  return { goal: updatedGoal, report };
}
