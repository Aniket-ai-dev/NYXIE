import { listBudgets, listWallets } from "@/modules/finance/service";
import { listShoppingLists } from "@/modules/ration/service";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";
import { ListsClient } from "./ListsClient";

export default async function ShoppingListsPage() {
  const user = await requireAuthenticatedUser();
  const [identity, { lists }, { budgets }, wallets] = await Promise.all([
    getUserIdentityBundle(user.id),
    listShoppingLists(user.id),
    listBudgets(user.id),
    listWallets(user.id),
  ]);

  const currency = identity?.preferences.currency ?? "INR";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Shopping Lists</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Manage active ration checklists and reusable monthly templates.
        </p>
      </div>
      <ListsClient
        currency={currency}
        lists={lists}
        budgets={budgets}
        wallets={wallets}
      />
    </div>
  );
}
