import Link from "next/link";
import { listWallets } from "@/modules/finance/service";
import { listSavingsGoals } from "@/modules/savings/service";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";
import { SavingsGoalsClient } from "./SavingsGoalsClient";

export default async function SavingsGoalsPage() {
  const user = await requireAuthenticatedUser();
  const [identity, wallets, savings] = await Promise.all([
    getUserIdentityBundle(user.id),
    listWallets(user.id),
    listSavingsGoals(user.id),
  ]);
  const currency = identity?.preferences.currency ?? "INR";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Savings Goals
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Ledger-backed savings goals separating virtual earmarks from atomic wallet-to-wallet transfers.
          </p>
        </div>
        <Link
          href="/finance"
          className="inline-flex min-h-[40px] items-center rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-card)] px-4 text-xs font-extrabold hover:bg-[#FDFD96] hover:text-[#111111]"
        >
          ← Back to Finance
        </Link>
      </div>
      <SavingsGoalsClient
        currency={currency}
        wallets={wallets}
        goals={savings.goals}
        contributionsByGoal={savings.contributionsByGoal}
        unallocatedByWallet={savings.unallocatedByWallet}
      />
    </div>
  );
}
