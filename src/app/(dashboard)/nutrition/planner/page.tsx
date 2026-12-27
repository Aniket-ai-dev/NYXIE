import Link from "next/link";
import { getLocalDateKey } from "@/lib/date";
import { listMeals } from "@/modules/nutrition/service";
import { listShoppingLists } from "@/modules/ration/service";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";
import { MealPlannerClient } from "./MealPlannerClient";

export default async function MealPlannerPage() {
  const user = await requireAuthenticatedUser();
  const [identity, meals, { lists }] = await Promise.all([
    getUserIdentityBundle(user.id),
    listMeals(user.id),
    listShoppingLists(user.id),
  ]);

  const tz = identity?.preferences.timezone ?? "Asia/Kolkata";
  const todayLocal = getLocalDateKey(new Date(), tz);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Meal Planner</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Organize meals and send ingredients directly to Ration lists.
          </p>
        </div>
        <Link
          href="/nutrition"
          className="inline-flex min-h-[42px] w-full sm:w-auto items-center justify-center rounded-xl border-2 border-[#111111] bg-[#FFFDF7] px-4 text-sm font-bold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#87CEEB]"
        >
          Nutrition Overview
        </Link>
      </div>

      <MealPlannerClient
        meals={meals}
        shoppingLists={lists.filter((l) => l.status !== "purchased")}
        todayLocal={todayLocal}
      />
    </div>
  );
}
