import { describe, expect, it, beforeEach } from "vitest";
import { resetHarnessState } from "@/services/database/harness";
import {
  computeLineCostMinor,
  computeShoppingListTotals,
  convertQuantity,
  summarizePriceHistory,
} from "@/modules/ration/units";
import {
  addShoppingListItem,
  confirmShoppingListPurchase,
  createProduct,
  createShoppingList,
  getShoppingListDetail,
} from "@/modules/ration/service";
import {
  computeBudgetSnapshot,
  createBudget,
  createWallet,
  listTransactions,
  listWallets,
} from "@/modules/finance/service";

describe("Ration unit math and purchase confirmation integration", () => {
  const userId = "33333333-3333-4333-8333-333333333333";

  beforeEach(() => {
    resetHarnessState();
  });

  it("handles unit conversions and integer minor-unit line totals", () => {
    expect(convertQuantity(1.5, "kg", "g")).toBe(1500);
    expect(convertQuantity(500, "ml", "litre")).toBe(0.5);
    expect(convertQuantity(2, "dozen", "piece")).toBe(24);
    expect(computeLineCostMinor(1.5, 12000)).toBe(18000); // 1.5 * ₹120 = ₹180.00
  });

  it("computes historical price trends accurately", () => {
    const summary = summarizePriceHistory([
      {
        id: "1",
        user_id: userId,
        product_id: "p1",
        unit_price_minor: 11000,
        unit: "kg",
        quantity_basis: 1,
        store_name: "A",
        observed_at: "2026-11-01T00:00:00.000Z",
        created_at: "2026-11-01T00:00:00.000Z",
      },
      {
        id: "2",
        user_id: userId,
        product_id: "p1",
        unit_price_minor: 12500,
        unit: "kg",
        quantity_basis: 1,
        store_name: "B",
        observed_at: "2026-12-01T00:00:00.000Z",
        created_at: "2026-12-01T00:00:00.000Z",
      },
    ]);
    expect(summary.latestMinor).toBe(12500);
    expect(summary.minMinor).toBe(11000);
    expect(summary.maxMinor).toBe(12500);
    expect(summary.deltaFromPreviousMinor).toBe(1500);
  });

  it("keeps planned grocery items out of actual budget and creates exactly one expense on confirmation retry", async () => {
    const wallet = await createWallet(userId, {
      name: "Household UPI",
      type: "upi",
      currency: "INR",
      opening_balance_minor: 500000,
    });
    const budget = await createBudget(userId, {
      name: "Monthly Food & Ration",
      period_type: "monthly",
      period_start: "2026-12-01",
      period_end: "2026-12-31",
      total_limit_minor: 500000,
      currency: "INR",
      alert_threshold_pct: 80,
    });
    const rice = await createProduct(userId, {
      name: "Basmati Rice",
      category: "Grains",
      default_unit: "kg",
      default_quantity: 5,
      is_frequent: true,
      notes: "",
    });
    const list = await createShoppingList(userId, {
      title: "December Ration",
      list_type: "monthly_ration",
      is_template: false,
      target_budget_id: budget.id,
      target_wallet_id: wallet.id,
    });

    await addShoppingListItem(userId, list.id, {
      product_id: rice.id,
      item_name: "Basmati Rice",
      category: "Grains",
      quantity: 3,
      unit: "kg",
      estimated_unit_price_minor: 15000, // 3 * ₹150 = ₹450 (45000 paise)
      notes: "",
    });

    // Before confirmation: 0 actual transactions, budget remains ₹5,000
    expect(await listTransactions(userId)).toHaveLength(0);
    expect(computeBudgetSnapshot(budget, []).remainingMinor).toBe(500000);

    // Confirm purchase AND simulate network retry with same/new idempotency keys
    const res1 = await confirmShoppingListPurchase(
      userId,
      list.id,
      {
        actual_total_minor: 45000,
        wallet_id: wallet.id,
        budget_id: budget.id,
        currency: "INR",
      },
      "confirm-key-1"
    );
    const res2 = await confirmShoppingListPurchase(
      userId,
      list.id,
      {
        actual_total_minor: 45000,
        wallet_id: wallet.id,
        budget_id: budget.id,
        currency: "INR",
      },
      "confirm-key-1"
    );

    expect(res1.transaction.id).toBe(res2.transaction.id);
    expect(res2.deduplicated).toBe(true);

    const allTxs = await listTransactions(userId);
    expect(allTxs).toHaveLength(1);
    expect(allTxs[0]?.amount_minor).toBe(45000);

    const wallets = await listWallets(userId);
    expect(wallets[0]?.current_balance_minor).toBe(455000);

    const detail = await getShoppingListDetail(userId, list.id);
    expect(detail?.list.status).toBe("purchased");
    expect(computeShoppingListTotals(detail?.items ?? []).purchasedCount).toBe(1);
  });
});
