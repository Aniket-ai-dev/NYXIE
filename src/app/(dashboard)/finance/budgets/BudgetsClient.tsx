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
import type { BudgetSummarySnapshot } from "@/modules/finance/types";

export function BudgetsClient({
  currency,
  snapshots,
}: {
  currency: string;
  snapshots: BudgetSummarySnapshot[];
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [limitMajor, setLimitMajor] = useState("5000");
  const [periodType, setPeriodType] = useState<"monthly" | "custom">("monthly");
  const [periodStart, setPeriodStart] = useState(() => {
    const now = new Date();
    return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}-01`;
  });
  const [periodEnd, setPeriodEnd] = useState(() => {
    const now = new Date();
    const lastDay = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)
    );
    return lastDay.toISOString().slice(0, 10);
  });
  const [thresholdPct, setThresholdPct] = useState("80");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const totalLimitMinor = parseMajorToMinor(limitMajor, currency);
      const res = await fetch("/api/finance/budgets", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          name,
          period_type: periodType,
          period_start: periodStart,
          period_end: periodEnd,
          total_limit_minor: totalLimitMinor,
          currency,
          alert_threshold_pct: Number(thresholdPct) || 80,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Failed to create budget.");
      setName("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save budget.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    setError(null);
    try {
      const res = await fetch(`/api/finance/budgets/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setError(json.error ?? "Could not delete budget.");
        return;
      }
      router.refresh();
    } catch {
      setError("Network error while deleting budget.");
    }
  }

  return (
    <div className="space-y-6">
      <EditorialCard>
        <h2 className="text-lg font-semibold">Create Budget</h2>
        <form onSubmit={handleCreate} className="mt-4 space-y-4">
          {error ? <StatusBanner tone="error" message={error} /> : null}
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="budget-name">Budget Name</Label>
              <Input
                id="budget-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. December Household"
                required
              />
            </div>
            <div>
              <Label htmlFor="budget-limit">Limit ({currency})</Label>
              <Input
                id="budget-limit"
                value={limitMajor}
                onChange={(e) => setLimitMajor(e.target.value)}
                inputMode="decimal"
                required
              />
            </div>
            <div>
              <Label htmlFor="budget-period">Period Type</Label>
              <Select
                id="budget-period"
                value={periodType}
                onChange={(e) =>
                  setPeriodType(e.target.value as "monthly" | "custom")
                }
              >
                <option value="monthly">Monthly</option>
                <option value="custom">Custom Window</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="budget-start">Start Date</Label>
              <Input
                id="budget-start"
                type="date"
                value={periodStart}
                onChange={(e) => setPeriodStart(e.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="budget-end">End Date</Label>
              <Input
                id="budget-end"
                type="date"
                value={periodEnd}
                onChange={(e) => setPeriodEnd(e.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="budget-alert">Alert Threshold (%)</Label>
              <Input
                id="budget-alert"
                type="number"
                min={1}
                max={100}
                value={thresholdPct}
                onChange={(e) => setThresholdPct(e.target.value)}
              />
            </div>
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>
              {saving ? "Creating..." : "Create Budget"}
            </Button>
          </div>
        </form>
      </EditorialCard>

      {snapshots.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {snapshots.map((snap) => (
            <EditorialCard key={snap.budgetId} className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-lg font-semibold">{snap.name}</h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    Limit: {formatMinorCurrency(snap.totalLimitMinor, snap.currency)}
                  </p>
                </div>
                <Badge tone={snap.alertTriggered ? "danger" : "olive"}>
                  {snap.utilizationPct}% used
                </Badge>
              </div>

              <div className="h-3.5 w-full overflow-hidden rounded-full border-2 border-[var(--border-ink)] bg-[var(--surface-elevated)]">
                <div
                  className="h-full rounded-full bg-[#F4D738] border-r-2 border-[#111111] transition-all"
                  style={{ width: `${Math.min(100, Math.max(0, snap.utilizationPct))}%` }}
                />
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs">
                <div>
                  <p className="text-[var(--text-muted)]">Actual Spent</p>
                  <p className="font-semibold tabular-nums">
                    {formatMinorCurrency(snap.actualSpendMinor, snap.currency)}
                  </p>
                </div>
                <div>
                  <p className="text-[var(--text-muted)]">Remaining</p>
                  <p className="font-semibold tabular-nums">
                    {formatMinorCurrency(snap.remainingMinor, snap.currency)}
                  </p>
                </div>
                <div>
                  <p className="text-[var(--text-muted)]">Planned</p>
                  <p className="font-semibold tabular-nums">
                    {formatMinorCurrency(snap.plannedMinor, snap.currency)}
                  </p>
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleDelete(snap.budgetId)}
                >
                  Delete Budget
                </Button>
              </div>
            </EditorialCard>
          ))}
        </div>
      ) : (
        <EmptyState
          title="No budgets created yet"
          description="Create your monthly budget above to track actual vs. planned spending."
        />
      )}
    </div>
  );
}
