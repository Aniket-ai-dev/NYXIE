import { beforeEach, describe, expect, it } from "vitest";
import { resetHarnessState } from "@/services/database/harness";
import {
  computeBudgetSnapshot,
  createBudget,
  createTransaction,
  createWallet,
  deleteTransaction,
  listTransactions,
  listWallets,
  updateTransaction,
} from "@/modules/finance/service";

describe("Personal Finance domain & idempotency invariants", () => {
  const userA = "11111111-1111-4111-8111-111111111111";
  const userB = "22222222-2222-4222-8222-222222222222";

  beforeEach(() => {
    resetHarnessState();
  });

  it("calculates ₹5,000 - ₹450 = ₹4,550 in integer paise and excludes planned purchases", async () => {
    const wallet = await createWallet(userA, {
      name: "HDFC Bank",
      type: "bank",
      currency: "INR",
      opening_balance_minor: 500000,
    });
    const budget = await createBudget(userA, {
      name: "Monthly Budget",
      period_type: "monthly",
      period_start: "2026-12-01",
      period_end: "2026-12-31",
      total_limit_minor: 500000,
      currency: "INR",
      alert_threshold_pct: 80,
    });

    // Actual ₹450 expense
    await createTransaction(
      userA,
      {
        wallet_id: wallet.id,
        budget_id: budget.id,
        type: "expense",
        status: "actual",
        amount_minor: 45000,
        currency: "INR",
        category_name: "Groceries",
        payment_method: "upi",
        merchant_or_title: "Fresh Produce",
        notes: "",
        source_module: "manual",
        occurred_at: "2026-12-15T10:00:00.000Z",
      },
      "idem-1"
    );

    // Planned ₹2,000 expense — MUST NOT reduce actual balance or remaining budget
    await createTransaction(
      userA,
      {
        wallet_id: wallet.id,
        budget_id: budget.id,
        type: "expense",
        status: "planned",
        amount_minor: 200000,
        currency: "INR",
        category_name: "Utilities",
        payment_method: "upi",
        merchant_or_title: "Planned Internet Bill",
        notes: "",
        source_module: "manual",
        occurred_at: "2026-12-20T10:00:00.000Z",
      },
      "idem-2"
    );

    const wallets = await listWallets(userA);
    expect(wallets[0]?.current_balance_minor).toBe(455000);

    const txs = await listTransactions(userA);
    const snap = computeBudgetSnapshot(budget, txs);
    expect(snap.actualSpendMinor).toBe(45000);
    expect(snap.plannedMinor).toBe(200000);
    expect(snap.remainingMinor).toBe(455000);
  });

  it("prevents duplicate expenses on retry with identical Idempotency-Key", async () => {
    const wallet = await createWallet(userA, {
      name: "Cash",
      type: "cash",
      currency: "INR",
      opening_balance_minor: 100000,
    });

    const first = await createTransaction(
      userA,
      {
        wallet_id: wallet.id,
        type: "expense",
        status: "actual",
        amount_minor: 25000,
        currency: "INR",
        category_name: "Food",
        payment_method: "cash",
        merchant_or_title: "Lunch",
        notes: "",
        source_module: "manual",
      },
      "retry-key-abc"
    );
    const second = await createTransaction(
      userA,
      {
        wallet_id: wallet.id,
        type: "expense",
        status: "actual",
        amount_minor: 25000,
        currency: "INR",
        category_name: "Food",
        payment_method: "cash",
        merchant_or_title: "Lunch",
        notes: "",
        source_module: "manual",
      },
      "retry-key-abc"
    );

    expect(first.deduplicated).toBe(false);
    expect(second.deduplicated).toBe(true);
    expect(second.transaction.id).toBe(first.transaction.id);

    const wallets = await listWallets(userA);
    expect(wallets[0]?.current_balance_minor).toBe(75000);
  });

  it("recalculates wallet balance accurately on edit and delete", async () => {
    const wallet = await createWallet(userA, {
      name: "UPI",
      type: "upi",
      currency: "INR",
      opening_balance_minor: 500000,
    });

    const { transaction } = await createTransaction(userA, {
      wallet_id: wallet.id,
      type: "expense",
      status: "actual",
      amount_minor: 45000,
      currency: "INR",
      category_name: "Bills",
      payment_method: "upi",
      merchant_or_title: "Electric Bill",
      notes: "",
      source_module: "manual",
    });

    expect((await listWallets(userA))[0]?.current_balance_minor).toBe(455000);

    // Edit from ₹450 to ₹600
    await updateTransaction(userA, transaction.id, { amount_minor: 60000 });
    expect((await listWallets(userA))[0]?.current_balance_minor).toBe(440000);

    // Delete restores ₹600
    await deleteTransaction(userA, transaction.id);
    expect((await listWallets(userA))[0]?.current_balance_minor).toBe(500000);
  });

  it("enforces strict tenant isolation between User A and User B", async () => {
    const walletA = await createWallet(userA, {
      name: "User A Bank",
      type: "bank",
      currency: "INR",
      opening_balance_minor: 300000,
    });

    const { transaction } = await createTransaction(userA, {
      wallet_id: walletA.id,
      type: "expense",
      status: "actual",
      amount_minor: 10000,
      currency: "INR",
      category_name: "Books",
      payment_method: "upi",
      merchant_or_title: "Bookstore",
      notes: "",
      source_module: "manual",
    });

    expect(await listWallets(userB)).toHaveLength(0);
    expect(await listTransactions(userB)).toHaveLength(0);
    await expect(
      updateTransaction(userB, transaction.id, { amount_minor: 100 })
    ).rejects.toThrow("Transaction not found.");
  });
});
