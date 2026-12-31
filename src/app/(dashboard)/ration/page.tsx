import Link from "next/link";
import { Plus, ShoppingBasket } from "lucide-react";
import {
  Badge,
  DarkBentoCard,
  EditorialCard,
  EmptyState,
  PastelCard,
} from "@/components/ui/primitives";
import { formatMinorCurrency, sumMinor } from "@/lib/money";
import { listProducts, listShoppingLists } from "@/modules/ration/service";
import { computeShoppingListTotals } from "@/modules/ration/units";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";
import { DeleteShoppingListButton } from "./DeleteShoppingListButton";

export default async function RationOverviewPage() {
  const user = await requireAuthenticatedUser();
  const [identity, { products }, { lists, itemsByList }] = await Promise.all([
    getUserIdentityBundle(user.id),
    listProducts(user.id),
    listShoppingLists(user.id),
  ]);

  const currency = identity?.preferences.currency ?? "INR";
  const activeLists = lists.filter((l) => !l.is_template && l.status !== "archived");
  const templates = lists.filter((l) => l.is_template);

  const totalEstimatedPlannedMinor = sumMinor(
    activeLists
      .filter((l) => l.status !== "purchased")
      .map((l) => l.estimated_total_minor)
  );
  const totalConfirmedActualMinor = sumMinor(
    activeLists
      .filter((l) => l.status === "purchased")
      .map((l) => l.actual_total_minor)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Ration & Grocery Planner
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Planned lists never hit your actual budget until you confirm purchase.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/ration/products"
            className="inline-flex min-h-[42px] flex-1 sm:flex-initial items-center justify-center whitespace-nowrap rounded-xl border-2 border-[#111111] bg-[#FFFDF7] px-3.5 py-2 text-xs sm:text-sm font-bold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#87CEEB]"
          >
            Product Catalogue
          </Link>
          <Link
            href="/ration/lists"
            className="inline-flex min-h-[42px] flex-1 sm:flex-initial items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border-2 border-[#111111] bg-[#F4D738] px-4 py-2 text-xs sm:text-sm font-extrabold text-[#111111] shadow-[3px_3px_0_#111111] hover:bg-[#FFDB58] brutal-press"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" /> Shopping Lists
          </Link>
        </div>
      </div>

      <section className="grid gap-4 sm:grid-cols-3">
        <PastelCard tone="yellow">
          <p className="text-xs font-semibold uppercase opacity-75">
            Planned Grocery Estimate
          </p>
          <p className="mt-2 text-2xl font-bold tabular-nums">
            {formatMinorCurrency(totalEstimatedPlannedMinor, currency)}
          </p>
          <p className="mt-1 text-xs font-medium opacity-80">
            Excluded from actual finance expenses
          </p>
        </PastelCard>

        <PastelCard tone="salmon">
          <p className="text-xs font-semibold uppercase opacity-75">
            Confirmed Ration Spend
          </p>
          <p className="mt-2 text-2xl font-bold tabular-nums">
            {formatMinorCurrency(totalConfirmedActualMinor, currency)}
          </p>
          <p className="mt-1 text-xs font-medium opacity-80">
            Linked directly to Finance transactions
          </p>
        </PastelCard>

        <DarkBentoCard>
          <p className="text-xs font-semibold uppercase text-white/60">
            Catalogue &amp; Templates
          </p>
          <p className="mt-2 text-2xl font-bold text-white tabular-nums">
            {products.length} items · {templates.length} templates
          </p>
          <p className="mt-1 text-xs text-white/65">
            Price history tracked on each purchase
          </p>
        </DarkBentoCard>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Recent Shopping Lists</h2>
        {activeLists.length ? (
          <div className="grid gap-4 md:grid-cols-2">
            {activeLists.slice(0, 6).map((list) => {
              const items = itemsByList[list.id] ?? [];
              const totals = computeShoppingListTotals(items);
              return (
                <EditorialCard key={list.id} className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Link
                        href={`/ration/lists/${list.id}`}
                        className="inline-flex min-h-[44px] -my-2 items-center text-lg font-extrabold hover:underline"
                      >
                        {list.title}
                      </Link>
                      <p className="text-xs text-[var(--text-muted)]">
                        {list.list_type.replace("_", " ")} · {totals.checkedCount}/
                        {totals.totalItems} checked
                      </p>
                    </div>
                    <Badge
                      tone={list.status === "purchased" ? "olive" : "gold"}
                    >
                      {list.status}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="text-[var(--text-secondary)]">
                      Estimated:{" "}
                      <strong className="tabular-nums">
                        {formatMinorCurrency(totals.estimatedTotalMinor, currency)}
                      </strong>
                    </span>
                    <div className="flex items-center gap-2">
                      <Link
                        href={
                          list.status === "purchased"
                            ? `/ration/lists/${list.id}`
                            : `/ration/lists/${list.id}/confirm`
                        }
                        className="inline-flex min-h-[44px] items-center text-xs font-extrabold underline decoration-2 decoration-[#F4D738] underline-offset-2"
                      >
                        {list.status === "purchased"
                          ? "View Receipt"
                          : "Confirm Purchase →"}
                      </Link>
                      <DeleteShoppingListButton
                        listId={list.id}
                        listTitle={list.title}
                      />
                    </div>
                  </div>
                </EditorialCard>
              );
            })}
          </div>
        ) : (
          <EmptyState
            title="No active shopping lists"
            description="Plan your monthly ration or weekly grocery list without deducting from your budget until checkout."
            action={
              <Link
                href="/ration/lists"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border-2 border-[#111111] bg-[#F4D738] px-5 text-sm font-extrabold text-[#111111] shadow-[3px_3px_0_#111111]"
              >
                <ShoppingBasket className="h-4 w-4" /> Create Shopping List
              </Link>
            }
          />
        )}
      </section>
    </div>
  );
}
