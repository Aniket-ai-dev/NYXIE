import Link from "next/link";
import {
  Badge,
  EditorialCard,
  EmptyState,
  PastelCard,
  StripedProgressBar,
} from "@/components/ui/primitives";
import { WellnessQuickStrip } from "@/components/nutrition/WellnessQuickStrip";
import { formatUtcInUserTz, getLocalDateKey } from "@/lib/date";
import { getDailyWellnessSnapshot } from "@/modules/daily/service";
import {
  getMealEntriesForDateRange,
  getNutritionGoals,
  summarizeDailyNutrition,
} from "@/modules/nutrition/service";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";
import { NutritionGoalsClient } from "./NutritionGoalsClient";

export default async function NutritionDashboardPage() {
  const user = await requireAuthenticatedUser();
  const identity = await getUserIdentityBundle(user.id);
  const tz = identity?.preferences.timezone ?? "Asia/Kolkata";
  const todayLocal = getLocalDateKey(new Date(), tz);
  const [y, m, d] = todayLocal.split("-").map(Number);
  const thirtyDaysAgo = new Date(Date.UTC(y, m - 1, d - 30))
    .toISOString()
    .slice(0, 10);
  const [entries, goals, wellnessSnapshot] = await Promise.all([
    getMealEntriesForDateRange(user.id, thirtyDaysAgo, todayLocal, tz),
    getNutritionGoals(user.id),
    getDailyWellnessSnapshot(user.id, todayLocal, tz),
  ]);
  const summary = summarizeDailyNutrition(entries, tz, todayLocal);

  const pct = (val: number, target: number) =>
    target > 0 ? Math.min(100, Math.round((val * 100) / target)) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Food & Nutrition
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Optional daily food logs and meal plans ({todayLocal}).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/nutrition/planner"
            className="inline-flex min-h-[42px] flex-1 sm:flex-initial items-center justify-center rounded-xl border-2 border-[#111111] bg-[#FFFDF7] px-4 text-sm font-bold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#87CEEB]"
          >
            Meal Planner
          </Link>
          <Link
            href="/nutrition/log"
            className="inline-flex min-h-[42px] flex-1 sm:flex-initial items-center justify-center rounded-xl border-2 border-[#111111] bg-[#F4D738] px-5 text-sm font-extrabold text-[#111111] shadow-[3px_3px_0_#111111] hover:bg-[#FFDB58] brutal-press"
          >
            Log Food
          </Link>
        </div>
      </div>

      <EditorialCard className="border-[var(--border-warm)] bg-[var(--bg-cream)]/70 text-xs text-[var(--text-secondary)]">
        <strong>Informational Only:</strong> Nutrient values you enter or
        estimate are personal tracking logs, not medical or dietary advice.
        {summary.hasEstimated
          ? " Today's totals include user-editable estimates."
          : ""}
      </EditorialCard>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: "Calories",
            val: `${summary.calories} kcal`,
            target: `${goals.daily_calories} kcal`,
            pct: pct(summary.calories, goals.daily_calories),
            tone: "yellow" as const,
          },
          {
            label: "Protein",
            val: `${summary.protein_g} g`,
            target: `${goals.daily_protein_g} g`,
            pct: pct(summary.protein_g, goals.daily_protein_g),
            tone: "lavender" as const,
          },
          {
            label: "Carbs",
            val: `${summary.carbs_g} g`,
            target: `${goals.daily_carbs_g} g`,
            pct: pct(summary.carbs_g, goals.daily_carbs_g),
            tone: "cyan" as const,
          },
          {
            label: "Fat",
            val: `${summary.fat_g} g`,
            target: `${goals.daily_fat_g} g`,
            pct: pct(summary.fat_g, goals.daily_fat_g),
            tone: "mint" as const,
          },
        ].map((macro) => (
          <PastelCard key={macro.label} tone={macro.tone} className="space-y-2">
            <p className="text-xs font-bold uppercase opacity-75">
              {macro.label}
            </p>
            <p className="text-2xl font-bold tabular-nums">{macro.val}</p>
            <StripedProgressBar valuePct={macro.pct} showLabel={false} />
            <p className="text-xs font-medium opacity-80 tabular-nums">
              Target: {macro.target} ({macro.pct}%)
            </p>
          </PastelCard>
        ))}
      </section>

      <EditorialCard className="space-y-3">
        <h2 className="text-lg font-extrabold">Hydration & Daily Wellness</h2>
        <WellnessQuickStrip initial={wellnessSnapshot} />
      </EditorialCard>

      <NutritionGoalsClient goals={goals} />

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Recent Meal Entries</h2>
        {entries.length ? (
          <EditorialCard>
            <ul className="divide-y divide-[var(--border-subtle)]">
              {entries.slice(0, 10).map((e) => (
                <li
                  key={e.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{e.food_name}</span>
                      <Badge tone="neutral">{e.meal_slot}</Badge>
                      {e.is_estimated ? (
                        <Badge tone="gold">Estimate</Badge>
                      ) : null}
                    </div>
                    <p className="text-xs text-[var(--text-muted)]">
                      {e.servings} serving(s) ·{" "}
                      {formatUtcInUserTz(e.logged_at, tz)}
                    </p>
                  </div>
                  <span className="font-semibold tabular-nums">
                    {Math.round(e.calories * e.servings)} kcal
                  </span>
                </li>
              ))}
            </ul>
          </EditorialCard>
        ) : (
          <EmptyState
            title="No food entries logged yet"
            description="Log meals or custom foods manually whenever you wish to track nutrition."
          />
        )}
      </section>
    </div>
  );
}
