"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Badge,
  Button,
  EditorialCard,
  EmptyState,
  Input,
  Label,
  Select,
  StatusBanner,
} from "@/components/ui/primitives";
import { formatMinorCurrency } from "@/lib/money";
import type { BudgetRow, WalletRow } from "@/modules/finance/types";
import type { ShoppingListRow } from "@/modules/ration/types";
import { DeleteShoppingListButton } from "../DeleteShoppingListButton";

export function ListsClient({
  currency,
  lists,
  budgets,
  wallets,
}: {
  currency: string;
  lists: ShoppingListRow[];
  budgets: BudgetRow[];
  wallets: WalletRow[];
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [listType, setListType] = useState<"monthly_ration" | "weekly" | "custom">(
    "monthly_ration"
  );
  const [isTemplate, setIsTemplate] = useState(false);
  const [budgetId, setBudgetId] = useState(budgets[0]?.id ?? "");
  const [walletId, setWalletId] = useState(wallets[0]?.id ?? "");
  const [cloneFrom, setCloneFrom] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const templates = lists.filter((l) => l.is_template);

  async function handleCreateList(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/ration/lists", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          title,
          list_type: listType,
          is_template: isTemplate,
          target_budget_id: budgetId || null,
          target_wallet_id: walletId || null,
          ...(cloneFrom ? { clone_from_list_id: cloneFrom } : {}),
        }),
      });
      const json = (await res.json()) as {
        list?: ShoppingListRow;
        error?: string;
      };
      if (!res.ok || !json.list) {
        throw new Error(json.error ?? "Failed to create shopping list.");
      }
      setTitle("");
      router.push(`/ration/lists/${json.list.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create list.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <EditorialCard>
        <h2 className="text-lg font-semibold">Create Shopping List or Template</h2>
        <form onSubmit={handleCreateList} className="mt-4 space-y-4">
          {error ? <StatusBanner tone="error" message={error} /> : null}
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="list-title">List Title</Label>
              <Input
                id="list-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. January Monthly Ration"
                required
              />
            </div>
            <div>
              <Label htmlFor="list-type">List Type</Label>
              <Select
                id="list-type"
                value={listType}
                onChange={(e) =>
                  setListType(
                    e.target.value as "monthly_ration" | "weekly" | "custom"
                  )
                }
              >
                <option value="monthly_ration">Monthly Ration</option>
                <option value="weekly">Weekly Grocery</option>
                <option value="custom">Custom List</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="clone-template">Clone from Template (Optional)</Label>
              <Select
                id="clone-template"
                value={cloneFrom}
                onChange={(e) => setCloneFrom(e.target.value)}
              >
                <option value="">Start blank</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="list-budget">Target Budget</Label>
              <Select
                id="list-budget"
                value={budgetId}
                onChange={(e) => setBudgetId(e.target.value)}
              >
                <option value="">None</option>
                {budgets.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="list-wallet">Default Wallet</Label>
              <Select
                id="list-wallet"
                value={walletId}
                onChange={(e) => setWalletId(e.target.value)}
              >
                <option value="">None</option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={isTemplate}
                  onChange={(e) => setIsTemplate(e.target.checked)}
                  className="h-4 w-4 accent-[#111111]"
                />
                <span>Save as reusable template</span>
              </label>
            </div>
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>
              {saving ? "Creating..." : "Create List"}
            </Button>
          </div>
        </form>
      </EditorialCard>

      {lists.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {lists.map((list) => (
            <EditorialCard key={list.id} className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <Link
                    href={`/ration/lists/${list.id}`}
                    className="text-lg font-extrabold hover:underline"
                  >
                    {list.title}
                  </Link>
                  <p className="text-xs text-[var(--text-muted)]">
                    {list.list_type.replace("_", " ")}
                    {list.is_template ? " · Reusable Template" : ""}
                  </p>
                </div>
                <Badge tone={list.status === "purchased" ? "olive" : "gold"}>
                  {list.status}
                </Badge>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="tabular-nums">
                  Est:{" "}
                  {formatMinorCurrency(list.estimated_total_minor, currency)}
                  {list.status === "purchased"
                    ? ` · Actual: ${formatMinorCurrency(list.actual_total_minor, currency)}`
                    : ""}
                </span>
                <div className="flex items-center gap-2">
                  <Link
                    href={`/ration/lists/${list.id}`}
                    className="text-xs font-extrabold underline decoration-2 decoration-[#F4D738] underline-offset-2"
                  >
                    Open List →
                  </Link>
                  <DeleteShoppingListButton
                    listId={list.id}
                    listTitle={list.title}
                  />
                </div>
              </div>
            </EditorialCard>
          ))}
        </div>
      ) : (
        <EmptyState
          title="No shopping lists yet"
          description="Create your first monthly ration or weekly list above."
        />
      )}
    </div>
  );
}
