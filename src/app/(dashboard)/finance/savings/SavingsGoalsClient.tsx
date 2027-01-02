"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, RefreshCw } from "lucide-react";
import { apiMutate } from "@/lib/client/api";
import { formatMinorCurrency, parseMajorToMinor } from "@/lib/money";
import type { WalletRow } from "@/modules/finance/types";
import type {
  SavingsContributionRow,
  SavingsGoalRow,
  SavingsReconciliationReport,
} from "@/modules/savings/types";
import {
  Badge,
  BrutalBottomSheet,
  Button,
  EditorialCard,
  EmptyState,
  Input,
  Label,
  Select,
  StatusBanner,
  StripedProgressBar,
} from "@/components/ui/primitives";

export function SavingsGoalsClient({
  currency,
  wallets,
  goals,
  contributionsByGoal,
  unallocatedByWallet,
}: {
  currency: string;
  wallets: WalletRow[];
  goals: SavingsGoalRow[];
  contributionsByGoal: Record<string, SavingsContributionRow[]>;
  unallocatedByWallet: Record<string, number>;
}) {
  const router = useRouter();
  const activeWallets = wallets.filter((w) => !w.is_archived && w.currency === currency);

  const [title, setTitle] = useState("");
  const [targetMajor, setTargetMajor] = useState("");
  const [category, setCategory] = useState("Emergency");
  const [sourceWalletId, setSourceWalletId] = useState(activeWallets[0]?.id ?? "");
  const [destWalletId, setDestWalletId] = useState(activeWallets[1]?.id ?? "");
  const [creating, setCreating] = useState(false);

  const [selectedGoal, setSelectedGoal] = useState<SavingsGoalRow | null>(null);
  const [contribKind, setContribKind] = useState<"earmark" | "transfer">("earmark");
  const [contribAmount, setContribAmount] = useState("");
  const [contribSrc, setContribSrc] = useState(activeWallets[0]?.id ?? "");
  const [contribDst, setContribDst] = useState(activeWallets[1]?.id ?? "");
  const [contribNote, setContribNote] = useState("");
  const [overdraftPrompt, setOverdraftPrompt] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [reports, setReports] = useState<Record<string, SavingsReconciliationReport>>({});
  const [msg, setMsg] = useState<{ tone: "error" | "success" | "info"; text: string } | null>(null);

  async function handleCreateGoal(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setMsg(null);
    try {
      const targetMinor = parseMajorToMinor(targetMajor, currency);
      if (targetMinor <= 0) {
        setMsg({ tone: "error", text: "Target amount must be positive." });
        return;
      }
      const res = await apiMutate("/api/savings", {
        method: "POST",
        body: {
          title: title.trim(),
          category,
          currency,
          target_amount_minor: targetMinor,
          source_wallet_id: sourceWalletId || null,
          destination_wallet_id: destWalletId || null,
        },
      });
      if (!res.ok) {
        setMsg({ tone: "error", text: res.error ?? "Could not create savings goal." });
        return;
      }
      setTitle("");
      setTargetMajor("");
      setMsg({ tone: "success", text: "Savings goal created." });
      router.refresh();
    } finally {
      setCreating(false);
    }
  }

  async function submitContribution(confirmOverdraft = false) {
    if (!selectedGoal) return;
    setSubmitting(true);
    setMsg(null);
    try {
      const amountMinor = parseMajorToMinor(contribAmount, selectedGoal.currency);
      const res = await apiMutate<{ code?: string; error?: string }>(
        `/api/savings/${selectedGoal.id}/contribute`,
        {
          method: "POST",
          headers: { "Idempotency-Key": crypto.randomUUID() },
          body: {
            kind: contribKind,
            amount_minor: amountMinor,
            source_wallet_id: contribSrc || null,
            destination_wallet_id: contribKind === "transfer" ? (contribDst || null) : null,
            note: contribNote,
            confirm_transfer: contribKind === "transfer",
            confirm_overdraft: confirmOverdraft,
          },
        }
      );
      if (res.status === 409 && res.data?.code === "OVERDRAFT_CONFIRM_REQUIRED") {
        setOverdraftPrompt(true);
        return;
      }
      if (!res.ok) {
        setMsg({ tone: "error", text: res.error ?? "Contribution failed." });
        return;
      }
      setOverdraftPrompt(false);
      setSelectedGoal(null);
      setContribAmount("");
      setContribNote("");
      setMsg({
        tone: "success",
        text:
          contribKind === "transfer"
            ? "Actual wallet-to-wallet transfer recorded atomically (excluded from budgets/expenses)."
            : "Virtual earmark recorded on the savings ledger (wallet balance unchanged).",
      });
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  async function checkReconcile(goalId: string) {
    const res = await fetch(`/api/savings/${goalId}?reconcile=1`, { cache: "no-store" });
    const data = (await res.json()) as SavingsReconciliationReport;
    if (res.ok) {
      setReports((prev) => ({ ...prev, [goalId]: data }));
    }
  }

  async function rebuildProjection(goalId: string) {
    setMsg(null);
    const res = await apiMutate<{ report: SavingsReconciliationReport }>(
      `/api/savings/${goalId}/reconcile`,
      { method: "POST" }
    );
    if (!res.ok || !res.data) {
      setMsg({ tone: "error", text: res.error ?? "Rebuild failed." });
      return;
    }
    setReports((prev) => ({ ...prev, [goalId]: res.data!.report }));
    setMsg({ tone: "success", text: "Rebuilt cached goal totals from immutable ledger." });
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {msg ? <StatusBanner tone={msg.tone} message={msg.text} /> : null}

      {/* Unallocated Wallet Balance Strip */}
      {activeWallets.length > 0 ? (
        <EditorialCard className="space-y-2.5">
          <h2 className="text-sm font-extrabold">
            Wallet Unallocated Balances ({currency})
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Unallocated = actual wallet balance minus active virtual earmarks.
            Earmarks never alter real bank balances.
          </p>
          <div className="grid gap-2 sm:grid-cols-3 text-xs tabular-nums">
            {activeWallets.map((w) => {
              const unalloc = unallocatedByWallet[w.id] ?? w.current_balance_minor;
              const negative = unalloc < 0;
              return (
                <div
                  key={w.id}
                  className={`rounded-xl border-2 p-3 ${
                    negative
                      ? "border-[#111111] bg-[#FFB2EF] text-[#111111]"
                      : "border-[var(--border-ink)] bg-[var(--surface-elevated)]"
                  }`}
                >
                  <p className="font-extrabold">{w.name}</p>
                  <p className="mt-1">
                    Balance: <strong>{formatMinorCurrency(w.current_balance_minor, w.currency)}</strong>
                  </p>
                  <p>
                    Unallocated: <strong>{formatMinorCurrency(unalloc, w.currency)}</strong>
                  </p>
                  {negative ? (
                    <p className="mt-1 flex items-center gap-1 font-bold text-[11px]">
                      <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                      Over-earmarked warning
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
        </EditorialCard>
      ) : null}

      {/* Create Goal */}
      <EditorialCard>
        <form onSubmit={handleCreateGoal} className="space-y-3">
          <h2 className="text-lg font-extrabold">Create Savings Goal</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label htmlFor="sg-title">Goal Title</Label>
              <Input
                id="sg-title"
                required
                placeholder="e.g. Emergency Reserve"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="sg-target">Target ({currency})</Label>
              <Input
                id="sg-target"
                required
                inputMode="decimal"
                placeholder="50000"
                value={targetMajor}
                onChange={(e) => setTargetMajor(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="sg-cat">Category</Label>
              <Input
                id="sg-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="sg-src">Default Source Wallet</Label>
              <Select
                id="sg-src"
                value={sourceWalletId}
                onChange={(e) => setSourceWalletId(e.target.value)}
              >
                <option value="">None</option>
                {activeWallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="sg-dst">Default Savings Wallet (for transfers)</Label>
              <Select
                id="sg-dst"
                value={destWalletId}
                onChange={(e) => setDestWalletId(e.target.value)}
              >
                <option value="">None</option>
                {activeWallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex items-end">
              <Button type="submit" disabled={creating} className="w-full">
                {creating ? "Creating..." : "Add Savings Goal"}
              </Button>
            </div>
          </div>
        </form>
      </EditorialCard>

      {/* Goals Grid */}
      {goals.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2">
          {goals.map((g) => {
            const totalSaved = g.earmarked_minor + g.transferred_minor;
            const pct =
              g.target_amount_minor > 0
                ? Math.min(100, Math.round((totalSaved * 100) / g.target_amount_minor))
                : 0;
            const rep = reports[g.id];
            const history = contributionsByGoal[g.id] ?? [];

            return (
              <EditorialCard key={g.id} className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-extrabold">{g.title}</h3>
                    <p className="text-xs text-[var(--text-muted)]">
                      {g.category} · Target {formatMinorCurrency(g.target_amount_minor, g.currency)}
                    </p>
                  </div>
                  <Badge tone={g.status === "completed" ? "mint" : "gold"}>
                    {g.status}
                  </Badge>
                </div>

                <StripedProgressBar valuePct={pct} />

                <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                  <div className="rounded-xl border border-[var(--border-ink)] bg-[#FDFD96] p-2.5 text-[#111111]">
                    <p className="text-[10px] font-bold uppercase">Virtual Earmark</p>
                    <p className="text-sm font-black">
                      {formatMinorCurrency(g.earmarked_minor, g.currency)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--border-ink)] bg-[#BAFCA2] p-2.5 text-[#111111]">
                    <p className="text-[10px] font-bold uppercase">Actual Transfer</p>
                    <p className="text-sm font-black">
                      {formatMinorCurrency(g.transferred_minor, g.currency)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      setSelectedGoal(g);
                      setContribKind("earmark");
                      setContribSrc(g.source_wallet_id ?? activeWallets[0]?.id ?? "");
                      setContribDst(g.destination_wallet_id ?? activeWallets[1]?.id ?? "");
                      setOverdraftPrompt(false);
                    }}
                  >
                    + Contribute
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => checkReconcile(g.id)}
                  >
                    Check Reconciliation
                  </Button>
                  {rep && !rep.ok ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="danger"
                      onClick={() => rebuildProjection(g.id)}
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Rebuild Totals
                    </Button>
                  ) : null}
                </div>

                {rep ? (
                  <p className="flex items-center gap-1.5 text-[11px] font-bold">
                    {rep.ok ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Ledger reconciled (0 drift, 0 orphans).
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                        Drift detected: goal {rep.goalDriftMinor}, wallet {rep.walletDriftMinor}, orphans {rep.orphanIds.length}.
                      </>
                    )}
                  </p>
                ) : null}

                {history.length > 0 ? (
                  <ul className="border-t border-[var(--border-subtle)] pt-2 space-y-1 text-[11px] tabular-nums">
                    {history.slice(0, 4).map((c) => (
                      <li key={c.id} className="flex justify-between gap-2">
                        <span className="truncate font-semibold">
                          [{c.kind}] {c.note || "Contribution"}
                        </span>
                        <span className="shrink-0 font-bold">
                          {formatMinorCurrency(c.amount_minor, c.currency)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </EditorialCard>
            );
          })}
        </div>
      ) : (
        <EmptyState
          title="No savings goals yet"
          description="Create an emergency fund, travel reserve, or purchase target using virtual earmarks or real wallet-to-wallet transfers."
        />
      )}

      <BrutalBottomSheet
        open={Boolean(selectedGoal)}
        onClose={() => {
          setSelectedGoal(null);
          setOverdraftPrompt(false);
        }}
        title={selectedGoal ? `Contribute: ${selectedGoal.title}` : "Contribute"}
      >
        <div className="space-y-3.5">
          <div className="grid grid-cols-2 gap-2">
            {(["earmark", "transfer"] as const).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={contribKind === k}
                onClick={() => {
                  setContribKind(k);
                  setOverdraftPrompt(false);
                }}
                className={`min-h-[40px] rounded-xl border-2 text-xs font-extrabold cursor-pointer ${
                  contribKind === k
                    ? "border-[#111111] bg-[#111111] text-[#F4D738]"
                    : "border-[var(--border-ink)] bg-[var(--surface-elevated)]"
                }`}
              >
                {k === "earmark" ? "Virtual Earmark" : "Actual Transfer (Online)"}
              </button>
            ))}
          </div>

          <p className="text-xs text-[var(--text-secondary)]">
            {contribKind === "earmark"
              ? "Virtual earmark records an immutable allocation without moving money or changing wallet balances."
              : "Actual transfer atomically moves money between wallets and creates one transfer transaction (excluded from income/expense/budgets)."}
          </p>

          <div>
            <Label htmlFor="c-amt">Amount ({selectedGoal?.currency ?? currency})</Label>
            <Input
              id="c-amt"
              inputMode="decimal"
              value={contribAmount}
              onChange={(e) => setContribAmount(e.target.value)}
              placeholder="1000"
            />
          </div>

          <div>
            <Label htmlFor="c-src">Source Wallet</Label>
            <Select
              id="c-src"
              value={contribSrc}
              onChange={(e) => setContribSrc(e.target.value)}
            >
              <option value="">Select wallet...</option>
              {activeWallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({formatMinorCurrency(w.current_balance_minor, w.currency)})
                </option>
              ))}
            </Select>
          </div>

          {contribKind === "transfer" ? (
            <div>
              <Label htmlFor="c-dst">Destination Wallet</Label>
              <Select
                id="c-dst"
                value={contribDst}
                onChange={(e) => setContribDst(e.target.value)}
              >
                <option value="">Select wallet...</option>
                {activeWallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({formatMinorCurrency(w.current_balance_minor, w.currency)})
                  </option>
                ))}
              </Select>
            </div>
          ) : null}

          <div>
            <Label htmlFor="c-note">Note (optional)</Label>
            <Input
              id="c-note"
              value={contribNote}
              onChange={(e) => setContribNote(e.target.value)}
              placeholder="e.g. Monthly reserve"
            />
          </div>

          {overdraftPrompt ? (
            <StatusBanner
              tone="error"
              message="Overdraft Warning: this transfer exceeds the source wallet balance. Confirm only if intentional."
            />
          ) : null}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setSelectedGoal(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant={overdraftPrompt ? "danger" : "primary"}
              size="sm"
              disabled={submitting}
              onClick={() => submitContribution(overdraftPrompt)}
            >
              {submitting
                ? "Processing..."
                : overdraftPrompt
                  ? "Confirm Overdraft Transfer"
                  : contribKind === "transfer"
                    ? "Confirm & Transfer"
                    : "Record Earmark"}
            </Button>
          </div>
        </div>
      </BrutalBottomSheet>
    </div>
  );
}
