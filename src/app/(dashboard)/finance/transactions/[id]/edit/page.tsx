import { notFound } from "next/navigation";
import { TransactionForm } from "@/components/forms/TransactionForm";
import {
  getTransactionById,
  listBudgets,
  listWallets,
} from "@/modules/finance/service";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";

export default async function EditTransactionPage(props: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireAuthenticatedUser();
  const { id } = await props.params;

  const [identity, wallets, { budgets }, tx] = await Promise.all([
    getUserIdentityBundle(user.id),
    listWallets(user.id),
    listBudgets(user.id),
    getTransactionById(user.id, id),
  ]);

  if (!tx) {
    notFound();
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
          Edit Transaction
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Wallet and budget balances automatically reconcile on update.
        </p>
      </div>
      <TransactionForm
        currency={identity?.preferences.currency ?? tx.currency}
        wallets={wallets}
        budgets={budgets}
        existing={tx}
      />
    </div>
  );
}
