"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Label, Select, StatusBanner } from "@/components/ui/primitives";
import { parseMajorToMinor } from "@/lib/money";

export function WalletQuickCreate({ currency }: { currency: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [type, setType] = useState("bank");
  const [opening, setOpening] = useState("0");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const openingMinor = parseMajorToMinor(opening || "0", currency);
      const res = await fetch("/api/finance/wallets", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          name,
          type,
          currency,
          opening_balance_minor: openingMinor,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Failed to create wallet.");
      setName("");
      setOpening("0");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add wallet.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleCreate} className="space-y-3">
      {error ? <StatusBanner tone="error" message={error} /> : null}
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="sm:col-span-2">
          <Label htmlFor="wallet-name">Wallet Name</Label>
          <Input
            id="wallet-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Primary Bank / Cash"
            required
          />
        </div>
        <div>
          <Label htmlFor="wallet-type">Type</Label>
          <Select
            id="wallet-type"
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            <option value="bank">Bank</option>
            <option value="upi">UPI</option>
            <option value="cash">Cash</option>
            <option value="card">Card</option>
            <option value="savings">Savings</option>
          </Select>
        </div>
        <div>
          <Label htmlFor="wallet-opening">Opening ({currency})</Label>
          <Input
            id="wallet-opening"
            value={opening}
            onChange={(e) => setOpening(e.target.value)}
            inputMode="decimal"
          />
        </div>
      </div>
      <div className="flex justify-end">
        <Button type="submit" disabled={saving} size="sm">
          {saving ? "Adding..." : "Add Wallet"}
        </Button>
      </div>
    </form>
  );
}
