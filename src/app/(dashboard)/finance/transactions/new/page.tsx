import { TransactionForm } from "@/components/forms/TransactionForm";
import { listBudgets, listWallets } from "@/modules/finance/service";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";

export default async function NewTransactionPage() {
  const user = await requireAuthenticatedUser();
  const [identity, wallets, { budgets }] = await Promise.all([
    getUserIdentityBundle(user.id),
    listWallets(user.id),
    listBudgets(user.id),
  ]);

  const currency = identity?.preferences.currency ?? "INR";

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
          New Transaction
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Choose Actual for confirmed cashflow or Planned to forecast without
          affecting current balances.
        </p>
      </div>
      <TransactionForm currency={currency} wallets={wallets} budgets={budgets} />
    </div>
  );
}
