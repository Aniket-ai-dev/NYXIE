import Link from "next/link";
import { Plus } from "lucide-react";
import { listTransactions } from "@/modules/finance/service";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";
import { TransactionsClient } from "./TransactionsClient";

export default async function TransactionsPage() {
  const user = await requireAuthenticatedUser();
  const [identity, transactions] = await Promise.all([
    getUserIdentityBundle(user.id),
    listTransactions(user.id),
  ]);

  const tz = identity?.preferences.timezone ?? "Asia/Kolkata";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Transactions
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Search, filter, and audit every financial entry.
          </p>
        </div>
        <Link
          href="/finance/transactions/new"
          className="inline-flex min-h-[42px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl border-2 border-[#111111] bg-[#F4D738] px-5 text-sm font-extrabold text-[#111111] shadow-[3px_3px_0_#111111] hover:bg-[#FFDB58] brutal-press"
        >
          <Plus className="h-4 w-4 stroke-[2.5]" /> Add Transaction
        </Link>
      </div>

      <TransactionsClient transactions={transactions} timezone={tz} />
    </div>
  );
}
