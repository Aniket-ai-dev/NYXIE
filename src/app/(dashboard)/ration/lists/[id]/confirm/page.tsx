import { notFound } from "next/navigation";
import { listBudgets, listWallets } from "@/modules/finance/service";
import { getShoppingListDetail } from "@/modules/ration/service";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";
import { ConfirmPurchaseClient } from "./ConfirmPurchaseClient";

export default async function PurchaseConfirmationPage(props: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireAuthenticatedUser();
  const { id } = await props.params;
  const [identity, detail, wallets, { budgets }] = await Promise.all([
    getUserIdentityBundle(user.id),
    getShoppingListDetail(user.id, id),
    listWallets(user.id),
    listBudgets(user.id),
  ]);

  if (!detail) {
    notFound();
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
          Confirm Purchase: {detail.list.title}
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Verify the actual bill total before creating a linked Finance expense.
        </p>
      </div>
      <ConfirmPurchaseClient
        currency={identity?.preferences.currency ?? "INR"}
        list={detail.list}
        items={detail.items}
        wallets={wallets}
        budgets={budgets}
      />
    </div>
  );
}
