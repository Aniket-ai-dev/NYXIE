"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Badge,
  ConfirmButton,
  EditorialCard,
  EmptyState,
  Input,
  Select,
  StatusBanner,
} from "@/components/ui/primitives";
import { formatUtcInUserTz } from "@/lib/date";
import { formatMinorCurrency } from "@/lib/money";
import type { TransactionRow } from "@/modules/finance/types";

export function TransactionsClient({
  transactions,
  timezone,
}: {
  transactions: TransactionRow[];
  timezone: string;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filtered = transactions.filter((tx) => {
    if (statusFilter && tx.status !== statusFilter) return false;
    if (typeFilter && tx.type !== typeFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        tx.merchant_or_title.toLowerCase().includes(q) ||
        tx.category_name.toLowerCase().includes(q) ||
        tx.notes.toLowerCase().includes(q)
      );
    }
    return true;
  });

  async function handleDelete(id: string) {
    setActionError(null);
    setDeletingId(id);
    try {
      const res = await fetch(`/api/finance/transactions/${id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setActionError(json.error ?? "Could not delete transaction.");
        return;
      }
      router.refresh();
    } catch {
      setActionError("Network error while deleting transaction.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-5">
      {actionError ? <StatusBanner tone="error" message={actionError} /> : null}
      <EditorialCard className="grid gap-3 sm:grid-cols-4">
        <div className="sm:col-span-2">
          <Input
            aria-label="Search transactions"
            placeholder="Search merchant, category, notes..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">All Statuses</option>
          <option value="actual">Actual</option>
          <option value="planned">Planned</option>
          <option value="reserved">Reserved</option>
          <option value="cancelled">Cancelled</option>
        </Select>
        <Select
          aria-label="Filter by type"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
        >
          <option value="">All Types</option>
          <option value="expense">Expense</option>
          <option value="income">Income</option>
          <option value="transfer">Transfer</option>
        </Select>
      </EditorialCard>

      {filtered.length ? (
        <EditorialCard>
          <ul className="divide-y-2 divide-[var(--border-subtle)]">
            {filtered.map((tx) => (
              <li
                key={tx.id}
                className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/finance/transactions/${tx.id}/edit`}
                      className="font-bold hover:underline"
                    >
                      {tx.merchant_or_title}
                    </Link>
                    <Badge
                      tone={
                        tx.status === "actual"
                          ? "olive"
                          : tx.status === "planned"
                            ? "gold"
                            : "neutral"
                      }
                    >
                      {tx.status}
                    </Badge>
                    {tx.source_module === "ration" ? (
                      <Badge tone="brand">From Ration</Badge>
                    ) : null}
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    {tx.category_name} · {tx.payment_method.toUpperCase()} ·{" "}
                    {formatUtcInUserTz(tx.occurred_at, timezone, "dd MMM yyyy")}
                    {tx.notes ? ` · ${tx.notes}` : ""}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <span className="text-base font-extrabold tabular-nums">
                    {tx.type === "income"
                      ? "+"
                      : tx.type === "transfer"
                        ? "⇄ "
                        : "-"}
                    {formatMinorCurrency(tx.amount_minor, tx.currency)}
                  </span>
                  <Link
                    href={`/finance/transactions/${tx.id}/edit`}
                    className="inline-flex min-h-[38px] items-center rounded-xl border-2 border-[#111111] bg-[#87CEEB] px-3.5 text-xs font-bold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#69D2E7]"
                  >
                    Edit
                  </Link>
                  <ConfirmButton
                    ariaLabel={`Delete ${tx.merchant_or_title}`}
                    busy={deletingId === tx.id}
                    onConfirm={() => handleDelete(tx.id)}
                  />
                </div>
              </li>
            ))}
          </ul>
        </EditorialCard>
      ) : (
        <EmptyState
          title="No matching transactions"
          description="Try clearing filters or create a new transaction."
          action={
            <Link
              href="/finance/transactions/new"
              className="inline-flex min-h-[44px] items-center rounded-xl border-2 border-[#111111] bg-[#F4D738] px-5 text-sm font-extrabold text-[#111111] shadow-[3px_3px_0_#111111]"
            >
              Add Transaction
            </Link>
          }
        />
      )}
    </div>
  );
}
