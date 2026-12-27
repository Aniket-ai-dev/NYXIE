"use client";

import { useState } from "react";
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
import type { ProductPriceRow, ProductRow } from "@/modules/ration/types";
import { summarizePriceHistory } from "@/modules/ration/units";

export function ProductsClient({
  currency,
  products,
  prices,
}: {
  currency: string;
  products: ProductRow[];
  prices: ProductPriceRow[];
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Grains & Staples");
  const [unit, setUnit] = useState("kg");
  const [qty, setQty] = useState("1");
  const [priceMajor, setPriceMajor] = useState("");
  const [storeName, setStoreName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const initialMinor = priceMajor.trim()
        ? parseMajorToMinor(priceMajor, currency)
        : undefined;
      const res = await fetch("/api/ration/products", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          name,
          category,
          default_unit: unit,
          default_quantity: Number(qty) || 1,
          is_frequent: true,
          initial_unit_price_minor: initialMinor,
          store_name: storeName,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Failed to create product.");
      setName("");
      setPriceMajor("");
      setStoreName("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save product.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <EditorialCard>
        <h2 className="text-lg font-semibold">Add Catalogue Product</h2>
        <form onSubmit={handleCreateProduct} className="mt-4 space-y-4">
          {error ? <StatusBanner tone="error" message={error} /> : null}
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="prod-name">Product Name</Label>
              <Input
                id="prod-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Basmati Rice"
                required
              />
            </div>
            <div>
              <Label htmlFor="prod-cat">Category</Label>
              <Input
                id="prod-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label htmlFor="prod-qty">Default Qty</Label>
                <Input
                  id="prod-qty"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  inputMode="decimal"
                />
              </div>
              <div>
                <Label htmlFor="prod-unit">Unit</Label>
                <Select
                  id="prod-unit"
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
            </div>
            <div>
              <Label htmlFor="prod-price">Reference Unit Price ({currency})</Label>
              <Input
                id="prod-price"
                value={priceMajor}
                onChange={(e) => setPriceMajor(e.target.value)}
                placeholder="e.g. 120"
                inputMode="decimal"
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="prod-store">Store / Source (Optional)</Label>
              <Input
                id="prod-store"
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                placeholder="e.g. Local Kirana / Supermarket"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Add to Catalogue"}
            </Button>
          </div>
        </form>
      </EditorialCard>

      {products.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {products.map((prod) => {
            const prodPrices = prices.filter((p) => p.product_id === prod.id);
            const trend = summarizePriceHistory(prodPrices);
            return (
              <EditorialCard key={prod.id} className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold">{prod.name}</h3>
                    <p className="text-xs text-[var(--text-muted)]">
                      {prod.category} · Default {prod.default_quantity}{" "}
                      {prod.default_unit}
                    </p>
                  </div>
                  <Badge tone="neutral">{prod.default_unit}</Badge>
                </div>

                {trend.latestMinor !== null ? (
                  <div className="grid grid-cols-3 gap-2 rounded-xl border-2 border-[var(--border-subtle)] bg-[var(--bg-cream)] p-3 text-xs">
                    <div>
                      <span className="text-[var(--text-muted)]">Latest</span>
                      <p className="font-semibold tabular-nums">
                        {formatMinorCurrency(trend.latestMinor, currency)}
                      </p>
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)]">Min / Max</span>
                      <p className="font-semibold tabular-nums">
                        {formatMinorCurrency(trend.minMinor ?? 0, currency, {
                          omitZeroDecimals: true,
                        })}{" "}
                        –{" "}
                        {formatMinorCurrency(trend.maxMinor ?? 0, currency, {
                          omitZeroDecimals: true,
                        })}
                      </p>
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)]">Average</span>
                      <p className="font-semibold tabular-nums">
                        {formatMinorCurrency(trend.avgMinor ?? 0, currency)}
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-[var(--text-muted)]">
                    No price observations recorded yet.
                  </p>
                )}
              </EditorialCard>
            );
          })}
        </div>
      ) : (
        <EmptyState
          title="No catalogue products yet"
          description="Add staple foods and household items to reuse across monthly ration lists."
        />
      )}
    </div>
  );
}
