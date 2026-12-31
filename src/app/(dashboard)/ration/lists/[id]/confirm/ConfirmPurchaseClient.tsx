"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  EditorialCard,
  Input,
  Label,
  Select,
  StatusBanner,
} from "@/components/ui/primitives";
import {
  formatMinorCurrency,
  minorToDecimalInput,
  parseMajorToMinor,
} from "@/lib/money";
import type { BudgetRow, WalletRow } from "@/modules/finance/types";
import type { ShoppingListItemRow, ShoppingListRow } from "@/modules/ration/types";
import { computeShoppingListTotals } from "@/modules/ration/units";

export function ConfirmPurchaseClient({
  currency,
  list,
  items,
  wallets,
  budgets,
}: {
  currency: string;
  list: ShoppingListRow;
  items: ShoppingListItemRow[];
  wallets: WalletRow[];
  budgets: BudgetRow[];
}) {
  const router = useRouter();
  const totals = computeShoppingListTotals(items);
  const [idempotencyKey] = useState(() => `ration-confirm-${list.id}-${crypto.randomUUID()}`);

  const [actualTotalMajor, setActualTotalMajor] = useState(() =>
    minorToDecimalInput(totals.estimatedTotalMinor, currency)
  );
  const [walletId, setWalletId] = useState(
    list.target_wallet_id ?? wallets[0]?.id ?? ""
  );
  const [budgetId, setBudgetId] = useState(
    list.target_budget_id ?? budgets[0]?.id ?? ""
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [itemActualDrafts, setItemActualDrafts] = useState<
    Record<string, { purchased: boolean; qty: string; unitPriceMajor: string }>
  >(() =>
    Object.fromEntries(
      items.map((item) => [
        item.id,
        {
          purchased: item.status !== "skipped",
          qty: String(item.quantity),
          unitPriceMajor: minorToDecimalInput(
            item.actual_unit_price_minor ?? item.estimated_unit_price_minor,
            currency
          ),
        },
      ])
    )
  );

  function updateDraft(
    itemId: string,
    patch: Partial<{ purchased: boolean; qty: string; unitPriceMajor: string }>
  ) {
    setItemActualDrafts((prev) => {
      const next = {
        ...prev,
        [itemId]: { ...prev[itemId]!, ...patch },
      };
      // Recompute suggested total minor safely from line items
      let sumMinorTotal = 0;
      let allValid = true;
      for (const item of items) {
        const d = next[item.id];
        if (!d || !d.purchased) continue;
        const q = Number(d.qty);
        if (!Number.isFinite(q) || q <= 0) {
          allValid = false;
          continue;
        }
        try {
          const pMinor = parseMajorToMinor(d.unitPriceMajor || "0", currency);
          sumMinorTotal += Math.round(q * pMinor);
        } catch {
          allValid = false;
        }
      }
      if (allValid) {
        setActualTotalMajor(minorToDecimalInput(sumMinorTotal, currency));
      }
      return next;
    });
  }

  const estimatedMinor = totals.estimatedTotalMinor;
  let parsedActualMinor = estimatedMinor;
  try {
    parsedActualMinor = parseMajorToMinor(actualTotalMajor || "0", currency);
  } catch {
    // Handled on submit
  }
  const differsFromEstimate = parsedActualMinor !== estimatedMinor;

  async function handleConfirm(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const actualMinor = parseMajorToMinor(actualTotalMajor, currency);
      const itemActuals = items.map((item) => {
        const d = itemActualDrafts[item.id];
        const qty = Number(d?.qty ?? item.quantity);
        const unitPriceMinor = parseMajorToMinor(
          d?.unitPriceMajor || "0",
          currency
        );
        return {
          item_id: item.id,
          quantity: Number.isFinite(qty) && qty > 0 ? qty : item.quantity,
          actual_unit_price_minor: unitPriceMinor,
          purchased: d ? d.purchased : item.status !== "skipped",
        };
      });
      const res = await fetch(`/api/ration/lists/${list.id}/confirm`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({
          actual_total_minor: actualMinor,
          wallet_id: walletId || null,
          budget_id: budgetId || null,
          currency,
          item_actuals: itemActuals,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Confirmation failed.");
      router.push(`/ration/lists/${list.id}`);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not confirm purchase."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <EditorialCard>
      <form onSubmit={handleConfirm} className="space-y-5">
        {error ? <StatusBanner tone="error" message={error} /> : null}

        <div className="rounded-2xl bg-[var(--bg-cream)]/80 p-4 text-sm">
          <p className="font-semibold">Purchase Confirmation Summary</p>
          <p className="mt-1 text-[var(--text-secondary)]">
            Estimated total:{" "}
            <strong className="tabular-nums">
              {formatMinorCurrency(estimatedMinor, currency)}
            </strong>{" "}
            across {totals.totalItems} item{totals.totalItems === 1 ? "" : "s"}.
          </p>
          {differsFromEstimate ? (
            <p className="mt-1.5 text-xs font-extrabold text-[var(--text-primary)] underline decoration-[#F4D738] decoration-2">
              Actual amount differs from estimate by{" "}
              {formatMinorCurrency(
                Math.abs(parsedActualMinor - estimatedMinor),
                currency
              )}
              . Confirming will record the actual bill below.
            </p>
          ) : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <Label htmlFor="actual-total">
              Final Paid Amount ({currency})
            </Label>
            <Input
              id="actual-total"
              value={actualTotalMajor}
              onChange={(e) => setActualTotalMajor(e.target.value)}
              inputMode="decimal"
              required
            />
          </div>
          <div>
            <Label htmlFor="confirm-wallet">Debit Wallet</Label>
            <Select
              id="confirm-wallet"
              value={walletId}
              onChange={(e) => setWalletId(e.target.value)}
            >
              <option value="">No wallet selected</option>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({formatMinorCurrency(w.current_balance_minor, w.currency)})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="confirm-budget">Apply to Budget</Label>
            <Select
              id="confirm-budget"
              value={budgetId}
              onChange={(e) => setBudgetId(e.target.value)}
            >
              <option value="">Unassigned</option>
              {budgets.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {items.length > 0 ? (
          <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[var(--text-muted)]">
              Per-Item Actual Quantities &amp; Prices
            </p>
            <div className="space-y-2">
              {items.map((item) => {
                const draft = itemActualDrafts[item.id] ?? {
                  purchased: true,
                  qty: String(item.quantity),
                  unitPriceMajor: minorToDecimalInput(
                    item.estimated_unit_price_minor,
                    currency
                  ),
                };
                return (
                  <div
                    key={item.id}
                    className="grid gap-2 sm:grid-cols-[1fr_100px_130px] items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-cream)]/60 p-2.5 text-sm"
                  >
                    <label className="flex items-center gap-2.5 cursor-pointer min-w-0">
                      <input
                        type="checkbox"
                        checked={draft.purchased}
                        onChange={(e) =>
                          updateDraft(item.id, { purchased: e.target.checked })
                        }
                        className="h-5 w-5 accent-[#111111]"
                      />
                      <span
                        className={
                          draft.purchased
                            ? "font-semibold truncate"
                            : "line-through text-[var(--text-muted)] truncate"
                        }
                      >
                        {item.item_name} ({item.unit})
                      </span>
                    </label>
                    <Input
                      aria-label={`Actual quantity for ${item.item_name}`}
                      inputMode="decimal"
                      disabled={!draft.purchased}
                      value={draft.qty}
                      onChange={(e) =>
                        updateDraft(item.id, { qty: e.target.value })
                      }
                    />
                    <Input
                      aria-label={`Actual unit price for ${item.item_name}`}
                      inputMode="decimal"
                      disabled={!draft.purchased}
                      value={draft.unitPriceMajor}
                      onChange={(e) =>
                        updateDraft(item.id, { unitPriceMajor: e.target.value })
                      }
                    />
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap justify-end gap-3">
          <Button type="button" variant="ghost" onClick={() => router.back()}>
            Back to List
          </Button>
          <Button type="submit" disabled={saving || list.status === "purchased"} size="lg">
            {list.status === "purchased"
              ? "Already Confirmed"
              : saving
                ? "Confirming..."
                : "Confirm Purchase & Create Single Expense"}
          </Button>
        </div>
      </form>
    </EditorialCard>
  );
}
