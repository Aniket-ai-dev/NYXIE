"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiMutate } from "@/lib/client/api";
import { formatMinorCurrency, parseMajorToMinor } from "@/lib/money";
import type { TravelItemRow } from "@/modules/life/types";
import {
  Badge,
  Button,
  EditorialCard,
  EmptyState,
  Input,
  Label,
  StatusBanner,
} from "@/components/ui/primitives";

export function TravelClient({
  items,
  currency,
}: {
  items: TravelItemRow[];
  currency: string;
}) {
  const router = useRouter();
  const [destination, setDestination] = useState("");
  const [plannedDate, setPlannedDate] = useState("");
  const [budgetMajor, setBudgetMajor] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!destination.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const budgetMinor = budgetMajor.trim()
        ? parseMajorToMinor(budgetMajor.trim(), currency)
        : 0;
      const res = await apiMutate("/api/life/travel", {
        method: "POST",
        body: {
          destination: destination.trim(),
          planned_date_local: plannedDate || null,
          budget_minor: budgetMinor,
          currency,
          notes: "",
        },
      });
      if (!res.ok) {
        setError(res.error ?? "Could not add destination.");
        return;
      }
      setDestination("");
      setPlannedDate("");
      setBudgetMajor("");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function toggleVisited(item: TravelItemRow) {
    setError(null);
    const res = await apiMutate(`/api/life/travel/${item.id}`, {
      method: "PATCH",
      body: { visited: !item.visited },
    });
    if (!res.ok) {
      setError(res.error ?? "Could not update destination.");
      return;
    }
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <EditorialCard>
        <form onSubmit={handleAdd} className="space-y-3">
          <h2 className="text-lg font-extrabold">Add Destination</h2>
          {error ? <StatusBanner tone="error" message={error} /> : null}
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label htmlFor="tr-dest">Destination</Label>
              <Input
                id="tr-dest"
                required
                placeholder="e.g. Kyoto, Japan"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="tr-date">Planned Date (optional)</Label>
              <Input
                id="tr-date"
                type="date"
                value={plannedDate}
                onChange={(e) => setPlannedDate(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="tr-budget">Budget Estimate ({currency})</Label>
              <Input
                id="tr-budget"
                inputMode="decimal"
                placeholder="0"
                value={budgetMajor}
                onChange={(e) => setBudgetMajor(e.target.value)}
              />
            </div>
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Add Destination"}
            </Button>
          </div>
        </form>
      </EditorialCard>

      {items.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {items.map((item) => (
            <EditorialCard key={item.id} className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-extrabold">{item.destination}</h3>
                  <Badge tone={item.visited ? "mint" : "cyan"}>
                    {item.visited ? "Visited" : "Planned"}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-[var(--text-secondary)] tabular-nums">
                  {item.planned_date_local ?? "Date TBD"} · Budget{" "}
                  {formatMinorCurrency(item.budget_minor, item.currency)}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant={item.visited ? "secondary" : "primary"}
                onClick={() => toggleVisited(item)}
              >
                {item.visited ? "Unmark" : "Mark Visited"}
              </Button>
            </EditorialCard>
          ))}
        </div>
      ) : (
        <EmptyState
          title="No destinations added yet"
          description="Save places you want to visit along with target dates and rough travel budgets."
        />
      )}
    </div>
  );
}
