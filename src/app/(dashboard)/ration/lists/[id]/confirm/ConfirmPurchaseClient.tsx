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
