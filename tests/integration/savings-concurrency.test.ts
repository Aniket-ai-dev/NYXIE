// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getSavingsByIdRoute } from "@/app/api/savings/[id]/route";
import { POST as contributeRoute } from "@/app/api/savings/[id]/contribute/route";
import { POST as reconcileRoute } from "@/app/api/savings/[id]/reconcile/route";
import {
  computeBudgetSnapshot,
  createBudget,
  createWallet,
  getWalletById,
  listTransactions,
  updateWallet,
} from "@/modules/finance/service";
import { createSavingsGoal } from "@/modules/savings/service";
import {
  loadHarnessState,
  mutateHarnessState,
  resetHarnessState,
  saveHarnessState,
} from "@/services/database/harness";

const mockGetAuth = vi.fn();
vi.mock("@/services/auth/session", () => ({
  getAuthenticatedUser: () => mockGetAuth(),
  LOCAL_SESSION_COOKIE: "lifeos_local_session",
}));

describe("Phase 5 savings goals ledger, atomic transfers, overdraft & reconciliation", () => {
  const userA = {
    id: "11111111-1111-4111-8111-111111111111",
    email: "saver@nyxie.app",
    emailVerified: true,
  };

  beforeEach(() => {
    resetHarnessState();
    const state = loadHarnessState();
    state.users.push({
      id: userA.id,
      email: userA.email,
      passwordHash: "synthetic",
      passwordSalt: "synthetic",
      emailVerified: true,
      createdAt: new Date().toISOString(),
    });
    saveHarnessState(state);
    mockGetAuth.mockResolvedValue(userA);
  });

  it("separates virtual earmarks from actual wallet transfers and excludes transfers from budgets/income/expense", async () => {
    const checking = await createWallet(userA.id, {
      name: "Checking",
      type: "bank",
      currency: "INR",
      opening_balance_minor: 100000,
    });
    const reserve = await createWallet(userA.id, {
      name: "Savings",
      type: "savings",
      currency: "INR",
      opening_balance_minor: 0,
    });
    const budget = await createBudget(userA.id, {
      name: "Jan Budget",
      period_type: "monthly",
      period_start: "2027-01-01",
      period_end: "2027-01-31",
      total_limit_minor: 50000,
      currency: "INR",
      alert_threshold_pct: 80,
    });
    const goal = await createSavingsGoal(userA.id, {
      title: "Emergency Fund",
      category: "Emergency",
      currency: "INR",
      target_amount_minor: 80000,
      source_wallet_id: checking.id,
      destination_wallet_id: reserve.id,
    });

    // 1. Virtual earmark MUST NOT change wallet balances
    const earRes = await contributeRoute(
      new NextRequest(`http://localhost:3000/api/savings/${goal.id}/contribute`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": "earmark-1",
        },
        body: JSON.stringify({
          kind: "earmark",
          amount_minor: 30000,
          source_wallet_id: checking.id,
        }),
      }),
      { params: Promise.resolve({ id: goal.id }) }
    );
    expect(earRes.status).toBe(201);
    expect((await getWalletById(userA.id, checking.id))?.current_balance_minor).toBe(100000);

    // 2. Actual transfer requires confirm_transfer & updates both wallets atomically
    const unconfirmed = await contributeRoute(
      new NextRequest(`http://localhost:3000/api/savings/${goal.id}/contribute`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "transfer",
          amount_minor: 40000,
          source_wallet_id: checking.id,
          destination_wallet_id: reserve.id,
        }),
      }),
      { params: Promise.resolve({ id: goal.id }) }
    );
    expect(unconfirmed.status).toBe(409);

    const txRes = await contributeRoute(
      new NextRequest(`http://localhost:3000/api/savings/${goal.id}/contribute`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": "transfer-1",
        },
        body: JSON.stringify({
          kind: "transfer",
          amount_minor: 40000,
          source_wallet_id: checking.id,
          destination_wallet_id: reserve.id,
          confirm_transfer: true,
        }),
      }),
      { params: Promise.resolve({ id: goal.id }) }
    );
    expect(txRes.status).toBe(201);
    const txJson = (await txRes.json()) as {
      contribution: { id: string };
      transaction: { source_module: string; source_id: string; type: string };
    };
    expect(txJson.transaction.source_module).toBe("savings");
    expect(txJson.transaction.source_id).toBe(txJson.contribution.id);
    expect(txJson.transaction.type).toBe("transfer");

    // Replay with exact idempotency-key must NOT double-debit
    await contributeRoute(
      new NextRequest(`http://localhost:3000/api/savings/${goal.id}/contribute`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": "transfer-1",
        },
        body: JSON.stringify({
          kind: "transfer",
          amount_minor: 40000,
          source_wallet_id: checking.id,
          destination_wallet_id: reserve.id,
          confirm_transfer: true,
        }),
      }),
      { params: Promise.resolve({ id: goal.id }) }
    );
    expect((await getWalletById(userA.id, checking.id))?.current_balance_minor).toBe(60000);
    expect((await getWalletById(userA.id, reserve.id))?.current_balance_minor).toBe(40000);

    // Budgets MUST exclude savings transfers
    const allTxs = await listTransactions(userA.id);
    const snap = computeBudgetSnapshot(budget, allTxs);
    expect(snap.actualSpendMinor).toBe(0);
    expect(snap.actualIncomeMinor).toBe(0);
  });

  it("enforces same-wallet 422, currency 422, archived 409, overdraft 409, read-only reconcile, and explicit rebuild", async () => {
    const wInr = await createWallet(userA.id, {
      name: "INR Main",
      type: "bank",
      currency: "INR",
      opening_balance_minor: 10000,
    });
    const wUsd = await createWallet(userA.id, {
      name: "USD Travel",
      type: "bank",
      currency: "USD",
      opening_balance_minor: 10000,
    });
    const wArch = await createWallet(userA.id, {
      name: "Old Savings",
      type: "savings",
      currency: "INR",
      opening_balance_minor: 0,
    });
    await updateWallet(userA.id, wArch.id, { is_archived: true });
    const wDest = await createWallet(userA.id, {
      name: "Goal Vault",
      type: "savings",
      currency: "INR",
      opening_balance_minor: 0,
    });

    const goal = await createSavingsGoal(userA.id, {
      title: "Laptop",
      category: "Gear",
      currency: "INR",
      target_amount_minor: 50000,
    });

    // Same wallet -> 422
    const same = await contributeRoute(
      new NextRequest(`http://localhost:3000/api/savings/${goal.id}/contribute`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "transfer",
          amount_minor: 1000,
          source_wallet_id: wInr.id,
          destination_wallet_id: wInr.id,
          confirm_transfer: true,
        }),
      }),
      { params: Promise.resolve({ id: goal.id }) }
    );
    expect(same.status).toBe(422);

    // Currency mismatch -> 422
    const cur = await contributeRoute(
      new NextRequest(`http://localhost:3000/api/savings/${goal.id}/contribute`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "transfer",
          amount_minor: 1000,
          source_wallet_id: wUsd.id,
          destination_wallet_id: wDest.id,
          confirm_transfer: true,
        }),
      }),
      { params: Promise.resolve({ id: goal.id }) }
    );
    expect(cur.status).toBe(422);

    // Archived wallet -> 409
    const arch = await contributeRoute(
      new NextRequest(`http://localhost:3000/api/savings/${goal.id}/contribute`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "transfer",
          amount_minor: 1000,
          source_wallet_id: wInr.id,
          destination_wallet_id: wArch.id,
          confirm_transfer: true,
        }),
      }),
      { params: Promise.resolve({ id: goal.id }) }
    );
    expect(arch.status).toBe(409);

    // Overdraft without confirm_overdraft -> 409 OVERDRAFT_CONFIRM_REQUIRED
    const od = await contributeRoute(
      new NextRequest(`http://localhost:3000/api/savings/${goal.id}/contribute`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "transfer",
          amount_minor: 20000,
          source_wallet_id: wInr.id,
          destination_wallet_id: wDest.id,
          confirm_transfer: true,
        }),
      }),
      { params: Promise.resolve({ id: goal.id }) }
    );
    expect(od.status).toBe(409);
    expect(((await od.json()) as { code: string }).code).toBe(
      "OVERDRAFT_CONFIRM_REQUIRED"
    );

    // Simulate cache drift & prove GET ?reconcile=1 NEVER auto-repairs
    await contributeRoute(
      new NextRequest(`http://localhost:3000/api/savings/${goal.id}/contribute`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "earmark",
          amount_minor: 5000,
          source_wallet_id: wInr.id,
        }),
      }),
      { params: Promise.resolve({ id: goal.id }) }
    );
    mutateHarnessState((state) => {
      state.collections.savings_goals = (state.collections.savings_goals ?? []).map(
        (g) => (g.id === goal.id ? { ...g, earmarked_minor: 999 } : g)
      );
    });

    const driftRes = await getSavingsByIdRoute(
      new NextRequest(`http://localhost:3000/api/savings/${goal.id}?reconcile=1`),
      { params: Promise.resolve({ id: goal.id }) }
    );
    const drift = (await driftRes.json()) as {
      ok: boolean;
      goalDriftMinor: number;
      cachedEarmarkedMinor: number;
    };
    expect(drift.ok).toBe(false);
    expect(drift.goalDriftMinor).toBe(-4001);
    expect(drift.cachedEarmarkedMinor).toBe(999);

    // Explicit POST /reconcile rebuilds cleanly from ledger
    const fixRes = await reconcileRoute(
      new NextRequest(`http://localhost:3000/api/savings/${goal.id}/reconcile`, {
        method: "POST",
      }),
      { params: Promise.resolve({ id: goal.id }) }
    );
    const fixed = (await fixRes.json()) as {
      goal: { earmarked_minor: number };
      report: { ok: boolean; goalDriftMinor: number };
    };
    expect(fixed.goal.earmarked_minor).toBe(5000);
    expect(fixed.report.ok).toBe(true);
    expect(fixed.report.goalDriftMinor).toBe(0);
  });
});
