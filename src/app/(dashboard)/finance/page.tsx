import Link from "next/link";
import { AlertTriangle, Plus, Wallet } from "lucide-react";
import { FinanceCategoryChart } from "@/components/charts/FinanceCategoryChart";
import {
  Badge,
  DarkBentoCard,
  EditorialCard,
  EmptyState,
  PastelCard,
} from "@/components/ui/primitives";
import { formatUtcInUserTz } from "@/lib/date";
import { formatMinorCurrency, sumMinor } from "@/lib/money";
import {
  computeBudgetSnapshot,
  listBudgets,
  listTransactions,
  listWallets,
  summarizeTransactionsByCategory,
} from "@/modules/finance/service";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";
import { WalletQuickCreate } from "./WalletQuickCreate";
import { WalletsListClient } from "./WalletsListClient";

export default async function FinanceOverviewPage() {
  const user = await requireAuthenticatedUser();
  const [identity, wallets, { budgets }, transactions] = await Promise.all([
    getUserIdentityBundle(user.id),
    listWallets(user.id),
    listBudgets(user.id),
    listTransactions(user.id),
  ]);

  const currency = identity?.preferences.currency ?? "INR";
  const tz = identity?.preferences.timezone ?? "Asia/Kolkata";

  const totalWalletBalanceMinor = sumMinor(
    wallets
      .filter((w) => w.currency === currency)
      .map((w) => w.current_balance_minor)
  );
  const actualExpenseMinor = sumMinor(
    transactions
      .filter(
        (t) =>
          t.type === "expense" &&
          t.status === "actual" &&
          t.currency === currency
      )
      .map((t) => t.amount_minor)
  );
  const plannedExpenseMinor = sumMinor(
    transactions
      .filter(
        (t) =>
          t.type === "expense" &&
          t.status === "planned" &&
          t.currency === currency
      )
      .map((t) => t.amount_minor)
  );
  const reservedExpenseMinor = sumMinor(
    transactions
      .filter(
        (t) =>
          t.type === "expense" &&
          t.status === "reserved" &&
          t.currency === currency
      )
      .map((t) => t.amount_minor)
  );
  const actualIncomeMinor = sumMinor(
    transactions
      .filter(
        (t) =>
          t.type === "income" &&
          t.status === "actual" &&
          t.currency === currency
      )
      .map((t) => t.amount_minor)
  );

  const budgetSnapshots = budgets.map((b) =>
    computeBudgetSnapshot(b, transactions)
  );
  const activeAlerts = budgetSnapshots.filter((s) => s.alertTriggered);
  const categoryBreakdown = summarizeTransactionsByCategory(transactions);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Personal Finance
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Actuals, planned commitments, and wallets stored in integer minor
            units.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/finance/savings"
            className="inline-flex min-h-[42px] flex-1 sm:flex-initial items-center justify-center whitespace-nowrap rounded-xl border-2 border-[#111111] bg-[#BAFCA2] px-3.5 py-2 text-xs sm:text-sm font-bold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#90EE90]"
          >
            Savings Goals
          </Link>
          <Link
            href="/finance/budgets"
            className="inline-flex min-h-[42px] flex-1 sm:flex-initial items-center justify-center whitespace-nowrap rounded-xl border-2 border-[#111111] bg-[#FFFDF7] px-3.5 py-2 text-xs sm:text-sm font-bold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#87CEEB]"
          >
            Manage Budgets
          </Link>
          <Link
            href="/finance/transactions/new"
            className="inline-flex min-h-[42px] flex-1 sm:flex-initial items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border-2 border-[#111111] bg-[#F4D738] px-4 py-2 text-xs sm:text-sm font-extrabold text-[#111111] shadow-[3px_3px_0_#111111] hover:bg-[#FFDB58] brutal-press"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" /> New Transaction
          </Link>
        </div>
      </div>

      {activeAlerts.length > 0 ? (
        <PastelCard tone="yellow">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-[#141519] shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-bold text-[#141519]">
                Budget Alert Threshold Reached
              </h2>
              <p className="mt-1 text-xs font-medium opacity-85">
                {activeAlerts
                  .map(
                    (a) =>
                      `${a.name} is at ${a.utilizationPct}% (${formatMinorCurrency(a.actualSpendMinor, a.currency)} spent)`
                  )
                  .join(" · ")}
              </p>
            </div>
          </div>
        </PastelCard>
      ) : null}

      {/* Top KPI Grid */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <DarkBentoCard>
          <p className="text-xs font-semibold uppercase text-white/60">
            Net Wallet Balance
          </p>
          <p className="mt-2 text-2xl font-bold text-white tabular-nums">
            {formatMinorCurrency(totalWalletBalanceMinor, currency)}
          </p>
          <p className="mt-1 text-xs text-white/65">
            Across {wallets.length} wallet{wallets.length === 1 ? "" : "s"}
          </p>
        </DarkBentoCard>

        <PastelCard tone="salmon">
          <p className="text-xs font-semibold uppercase opacity-75">
            Actual Spend
          </p>
          <p className="mt-2 text-2xl font-bold tabular-nums">
            {formatMinorCurrency(actualExpenseMinor, currency)}
          </p>
          <p className="mt-1 text-xs font-medium opacity-80">
            Confirmed expenses only
          </p>
        </PastelCard>

        <PastelCard tone="mint">
          <p className="text-xs font-semibold uppercase opacity-75">
            Actual Income
          </p>
          <p className="mt-2 text-2xl font-bold tabular-nums">
            {formatMinorCurrency(actualIncomeMinor, currency)}
          </p>
          <p className="mt-1 text-xs font-medium opacity-80">
            Confirmed inflows
          </p>
        </PastelCard>

        <PastelCard tone="cyan">
          <p className="text-xs font-semibold uppercase opacity-75">
            Planned &amp; Reserved
          </p>
          <p className="mt-2 text-2xl font-bold tabular-nums">
            {formatMinorCurrency(plannedExpenseMinor + reservedExpenseMinor, currency)}
          </p>
          <p className="mt-1 text-xs font-medium opacity-80">
            Excluded from actual spend
          </p>
        </PastelCard>
      </section>

      {/* Chart + Wallets */}
      <section className="grid gap-6 lg:grid-cols-2">
        <EditorialCard>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold">Actual Spending by Category</h2>
            <Badge tone="neutral">Confirmed</Badge>
          </div>
          <FinanceCategoryChart data={categoryBreakdown} currency={currency} />
        </EditorialCard>

        <EditorialCard className="space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold">Wallets & Accounts</h2>
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border-2 border-[#111111] bg-[#FDFD96]">
              <Wallet className="h-4 w-4 text-[#111111]" />
            </span>
          </div>

          <WalletsListClient wallets={wallets} />

          <div className="border-t border-[var(--border-subtle)] pt-4">
            <WalletQuickCreate currency={currency} />
          </div>
        </EditorialCard>
      </section>

      {/* Recent Transactions */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xl font-extrabold">Recent Transactions</h2>
          <Link
            href="/finance/transactions"
            className="inline-flex min-h-[44px] items-center text-sm font-extrabold underline decoration-2 decoration-[#F4D738] underline-offset-2"
          >
            View all transactions
          </Link>
        </div>

        {transactions.length ? (
          <EditorialCard>
            <ul className="divide-y-2 divide-[var(--border-subtle)]">
              {transactions.slice(0, 6).map((tx) => (
                <li
                  key={tx.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                >
                  <div className="min-w-0">
                    <Link
                      href={`/finance/transactions/${tx.id}/edit`}
                      className="inline-flex min-h-[44px] -my-2 items-center font-bold hover:underline"
                    >
                      {tx.merchant_or_title}
                    </Link>
                    <p className="text-xs text-[var(--text-muted)]">
                      {tx.category_name} ·{" "}
                      {formatUtcInUserTz(tx.occurred_at, tz, "dd MMM yyyy")}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5">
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
                    <span className="font-semibold tabular-nums">
                      {tx.type === "income"
                        ? "+"
                        : tx.type === "transfer"
                          ? "⇄ "
                          : "-"}
                      {formatMinorCurrency(tx.amount_minor, tx.currency)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </EditorialCard>
        ) : (
          <EmptyState
            title="No transactions yet"
            description="Record an expense, income, or planned future outlay to see live analytics."
            action={
              <Link
                href="/finance/transactions/new"
                className="inline-flex min-h-[44px] items-center rounded-xl border-2 border-[#111111] bg-[#F4D738] px-5 text-sm font-extrabold text-[#111111] shadow-[3px_3px_0_#111111]"
              >
                Create First Transaction
              </Link>
            }
          />
        )}
      </section>
    </div>
  );
}
