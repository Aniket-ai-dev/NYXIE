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
import { formatMinorCurrency, parseMajorToMinor } from "@/lib/money";
import { mutateWithOfflineFallback } from "@/lib/offline/sync-engine";
import type {
  ProductPriceRow,
  ProductRow,
  ShoppingItemStatus,
  ShoppingListItemRow,
  ShoppingListRow,
} from "@/modules/ration/types";
import {
  computeLineCostMinor,
  computeShoppingListTotals,
  summarizePriceHistory,
} from "@/modules/ration/units";
import { DeleteShoppingListButton } from "../../DeleteShoppingListButton";

export function ListDetailClient({
  currency,
  list,
  items,
  products,
  prices,
}: {
  currency: string;
  list: ShoppingListRow;
  items: ShoppingListItemRow[];
  products: ProductRow[];
  prices: ProductPriceRow[];
}) {
  const router = useRouter();
  const [selectedProductId, setSelectedProductId] = useState("");
  const [itemName, setItemName] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [unit, setUnit] = useState("kg");
  const [estPriceMajor, setEstPriceMajor] = useState("0");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totals = computeShoppingListTotals(items);
  const isLocked = list.status === "purchased";

  function handleSelectProduct(productId: string) {
    setSelectedProductId(productId);
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    setItemName(prod.name);
    setQuantity(String(prod.default_quantity));
    setUnit(prod.default_unit);
    const prodPrices = prices.filter((pr) => pr.product_id === prod.id);
    const summary = summarizePriceHistory(prodPrices);
    if (summary.latestMinor !== null) {
      setEstPriceMajor((summary.latestMinor / 100).toFixed(2));
    }
  }

  async function handleAddItem(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const estMinor = parseMajorToMinor(estPriceMajor || "0", currency);
      const result = await mutateWithOfflineFallback({
        endpoint: `/api/ration/lists/${list.id}/items`,
        method: "POST",
        payload: {
          product_id: selectedProductId || null,
          item_name: itemName,
          category: "Groceries",
          quantity: Number(quantity) || 1,
          unit,
          estimated_unit_price_minor: estMinor,
          notes: "",
        },
        entityType: "shopping_item",
        title: `Grocery: ${itemName}`,
      });
      if (result.queuedOffline) {
        window.dispatchEvent(new Event("lifeos:queue-updated"));
        setSelectedProductId("");
        setItemName("");
        setEstPriceMajor("0");
        return;
      }
      if (!result.responseOk) {
        throw new Error(result.error ?? "Failed to add item.");
      }
      setSelectedProductId("");
      setItemName("");
      setEstPriceMajor("0");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add item.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(item: ShoppingListItemRow) {
    const nextStatus: ShoppingItemStatus =
      item.status === "planned"
        ? "in_cart"
        : item.status === "in_cart"
          ? "planned"
          : item.status;
    await fetch(`/api/ration/lists/${list.id}/items`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itemId: item.id, status: nextStatus }),
    });
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <EditorialCard className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Badge tone={isLocked ? "olive" : "gold"}>{list.status}</Badge>
            <span className="text-xs text-[var(--text-muted)]">
              {totals.checkedCount}/{totals.totalItems} items checked
            </span>
          </div>
          <p className="mt-2 text-lg font-semibold tabular-nums">
            Estimated Total:{" "}
            {formatMinorCurrency(totals.estimatedTotalMinor, currency)}
          </p>
          {!isLocked ? (
            <p className="text-xs text-[var(--text-secondary)]">
              Planned items are NOT deducted from your budget until confirmed.
            </p>
          ) : (
            <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              Confirmed Actual:{" "}
              {formatMinorCurrency(list.actual_total_minor, currency)} (Linked
              to Finance)
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isLocked ? (
            <Link
              href={`/ration/lists/${list.id}/confirm`}
              className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl border-2 border-[#111111] bg-[#F4D738] px-5 text-sm font-extrabold text-[#111111] shadow-[3px_3px_0_#111111] hover:bg-[#FFDB58] brutal-press"
            >
              Confirm Purchase & Log Expense
            </Link>
          ) : list.linked_transaction_id ? (
            <Link
              href={`/finance/transactions/${list.linked_transaction_id}/edit`}
              className="inline-flex min-h-[42px] items-center rounded-xl border-2 border-[#111111] bg-[#87CEEB] px-4 text-sm font-bold text-[#111111] shadow-[2px_2px_0_#111111]"
            >
              View Linked Transaction
            </Link>
          ) : null}
          <DeleteShoppingListButton
            listId={list.id}
            listTitle={list.title}
            redirectTo="/ration/lists"
          />
        </div>
      </EditorialCard>

      {!isLocked ? (
        <EditorialCard>
          <h2 className="text-lg font-semibold">Add Grocery Item</h2>
          <form onSubmit={handleAddItem} className="mt-4 space-y-4">
            {error ? <StatusBanner tone="error" message={error} /> : null}
            <div className="grid gap-4 sm:grid-cols-4">
              <div className="sm:col-span-2">
                <Label htmlFor="pick-prod">Quick Pick from Catalogue</Label>
                <Select
                  id="pick-prod"
                  value={selectedProductId}
                  onChange={(e) => handleSelectProduct(e.target.value)}
                >
                  <option value="">Custom item...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.default_unit})
                    </option>
                  ))}
                </Select>
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="item-name">Item Name</Label>
                <Input
                  id="item-name"
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="e.g. Toor Dal"
                  required
                />
              </div>
              <div>
                <Label htmlFor="item-qty">Quantity</Label>
                <Input
                  id="item-qty"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  inputMode="decimal"
                  required
                />
              </div>
              <div>
                <Label htmlFor="item-unit">Unit</Label>
                <Select
                  id="item-unit"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                >
                  <option value="kg">kg</option>
                  <option value="g">g</option>
                  <option value="litre">litre</option>
                  <option value="ml">ml</option>
                  <option value="packet">packet</option>
                  <option value="piece">piece</option>
                  <option value="dozen">dozen</option>
                  <option value="custom">custom</option>
                </Select>
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="item-price">Est. Price per Unit ({currency})</Label>
                <Input
                  id="item-price"
                  value={estPriceMajor}
                  onChange={(e) => setEstPriceMajor(e.target.value)}
                  inputMode="decimal"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <Button type="submit" disabled={saving}>
                {saving ? "Adding..." : "Add Item to List"}
              </Button>
            </div>
          </form>
        </EditorialCard>
      ) : null}

      {items.length ? (
        <EditorialCard>
          <ul className="divide-y divide-[var(--border-subtle)]">
            {items.map((item) => {
              const lineEst = computeLineCostMinor(
                item.quantity,
                item.estimated_unit_price_minor
              );
              return (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                >
                  <div className="flex items-center gap-3">
                    {!isLocked ? (
                      <input
                        type="checkbox"
                        aria-label={`Mark ${item.item_name} in cart`}
                        checked={item.status === "in_cart"}
                        onChange={() => toggleStatus(item)}
                        className="h-4 w-4 accent-[#111111]"
                      />
                    ) : null}
                    <div>
                      <p className="font-medium">{item.item_name}</p>
                      <p className="text-xs text-[var(--text-muted)]">
                        {item.quantity} {item.unit} @{" "}
                        {formatMinorCurrency(
                          item.estimated_unit_price_minor,
                          currency
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Badge
                      tone={
                        item.status === "purchased"
                          ? "olive"
                          : item.status === "in_cart"
                            ? "brand"
                            : "neutral"
                      }
                    >
                      {item.status.replace("_", " ")}
                    </Badge>
                    <span className="font-semibold tabular-nums">
                      {formatMinorCurrency(lineEst, currency)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </EditorialCard>
      ) : (
        <EmptyState
          title="List is empty"
          description="Add grocery items above to estimate your monthly ration bill."
        />
      )}
    </div>
  );
}
