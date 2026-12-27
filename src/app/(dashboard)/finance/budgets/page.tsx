import Link from "next/link";
import {
  computeBudgetSnapshot,
  listBudgets,
  listTransactions,
} from "@/modules/finance/service";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";
import { BudgetsClient } from "./BudgetsClient";

export default async function BudgetsPage() {
  const user = await requireAuthenticatedUser();
  const [identity, { budgets }, transactions] = await Promise.all([
    getUserIdentityBundle(user.id),
    listBudgets(user.id),
    listTransactions(user.id),
  ]);

  const currency = identity?.preferences.currency ?? "INR";
  const snapshots = budgets.map((b) => computeBudgetSnapshot(b, transactions));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Budgets</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Planned items stay separate until confirmed as actual expenses.
          </p>
        </div>
        <Link
          href="/finance"
          className="inline-flex min-h-[42px] w-full sm:w-auto items-center justify-center rounded-xl border-2 border-[#111111] bg-[#FFFDF7] px-4 text-sm font-bold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#FDFD96]"
        >
          Back to Finance Overview
        </Link>
      </div>

      <BudgetsClient currency={currency} snapshots={snapshots} />
    </div>
  );
}
