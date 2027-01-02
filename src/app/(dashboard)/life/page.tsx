import Link from "next/link";
import {
  Calendar,
  Compass,
  HeartPulse,
  Lock,
  Plane,
  Sparkles,
  Sun,
} from "lucide-react";
import {
  EditorialCard,
  StripedProgressBar,
} from "@/components/ui/primitives";
import { getLocalDateKey } from "@/lib/date";
import { computeLifeBalance } from "@/lib/life/balance";
import { formatMinorCurrency, sumMinor } from "@/lib/money";
import { listDailyLogs } from "@/modules/daily/service";
import { listBudgets, listTransactions } from "@/modules/finance/service";
import { listGoalsWithMilestones } from "@/modules/goals/service";
import { listHabitsWithLogs } from "@/modules/habits/service";
import { listReviews } from "@/modules/reviews/service";
import { listTasks } from "@/modules/routine/service";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";

export default async function LifeHubPage() {
  const user = await requireAuthenticatedUser();
  const [
    identity,
    tasks,
    { habits, logsByHabit },
    { goals },
    { budgets },
    transactions,
    dailyLogs,
    reviews,
  ] = await Promise.all([
    getUserIdentityBundle(user.id),
    listTasks(user.id),
    listHabitsWithLogs(user.id),
    listGoalsWithMilestones(user.id),
    listBudgets(user.id),
    listTransactions(user.id),
    listDailyLogs(user.id, { limit: 7 }),
    listReviews(user.id),
  ]);

  const tz = identity?.preferences.timezone ?? "Asia/Kolkata";
  const currency = identity?.preferences.currency ?? "INR";
  const todayLocal = getLocalDateKey(new Date(), tz);
  const currentMonth = todayLocal.slice(0, 7);

  const dimensions = computeLifeBalance({
    todayLocal,
    currency,
    tasks,
    habits,
    logsByHabit,
    goals,
    budgets,
    transactions,
    dailyLogs,
    reviews,
  });

  const actualSpendMinor = sumMinor(
    transactions
      .filter(
        (t) =>
          t.type === "expense" &&
          t.status === "actual" &&
          t.currency === currency &&
          t.occurred_at.slice(0, 7) === currentMonth
      )
      .map((t) => t.amount_minor)
  );
  const projectedSpendMinor = sumMinor(
    transactions
      .filter(
        (t) =>
          t.type === "expense" &&
          (t.status === "planned" || t.status === "reserved") &&
          t.currency === currency &&
          t.occurred_at.slice(0, 7) === currentMonth
      )
      .map((t) => t.amount_minor)
  );

  const subLinks = [
    {
      href: "/life/annual",
      title: "Annual Planner",
      desc: "12-month overview and Q1–Q4 goals roadmap grounded in saved deadlines.",
      icon: Calendar,
      cta: "Open Annual Planner →",
    },
    {
      href: "/life/reviews",
      title: "Weekly & Monthly Reviews",
      desc: "Immutable ISO Monday–Sunday reviews with retroactive completion.",
      icon: Compass,
      cta: "Open Reviews →",
    },
    {
      href: "/life/dates",
      title: "Important Dates & Holidays",
      desc: "Offline Indian national & optional state holidays (2026–2030) + long weekends.",
      icon: Sun,
      cta: "Open Dates →",
    },
    {
      href: "/life/joy",
      title: "27 Things to Experience",
      desc: "Your Joy List for skills, books, experiences, destinations, and milestones.",
      icon: Sparkles,
      cta: "Open Joy List →",
    },
    {
      href: "/life/travel",
      title: "Travel Bucket List",
      desc: "Plan destinations and rough budgets without touching actual bank balances.",
      icon: Plane,
      cta: "Open Travel List →",
    },
    {
      href: "/life/letters",
      title: "Future-Self Letters",
      desc: "Encrypted time-capsule letters sealed server-side until their reveal date.",
      icon: Lock,
      cta: "Open Letters →",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl sm:text-3xl font-extrabold tracking-tight">
            <Compass className="h-7 w-7" aria-hidden="true" />
            Life Hub
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Transparent 5-area Life Balance calculated strictly from your persisted records ({todayLocal} · {tz}). Areas without records show &ldquo;No data&rdquo;.
          </p>
        </div>
        <Link
          href="/dashboard"
          className="inline-flex min-h-[42px] items-center rounded-xl border-2 border-[#111111] bg-[#F4D738] px-4 text-sm font-extrabold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#FFDB58]"
        >
          Back to Today
        </Link>
      </div>

      {/* Transparent 5-Area Life Balance Matrix */}
      <section aria-label="Life Balance" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {dimensions.map((d) => (
          <EditorialCard key={d.key} className="space-y-2 p-4">
            <p className="text-xs font-extrabold uppercase tracking-wide text-[var(--text-muted)]">
              {d.label}
            </p>
            <p className="text-2xl font-black tabular-nums">
              {d.score !== null ? `${d.score}%` : "No data"}
            </p>
            {d.score !== null ? (
              <StripedProgressBar valuePct={d.score} showLabel={false} />
            ) : null}
            <p className="text-[11px] font-medium text-[var(--text-secondary)]">
              {d.evidence}
            </p>
            <Link href={d.href} className="inline-block text-xs font-extrabold underline">
              Open →
            </Link>
          </EditorialCard>
        ))}
      </section>

      {/* Actual vs Projected Finance Distinction */}
      <EditorialCard className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-extrabold">
            {currentMonth} Actual vs Projected Spending ({currency})
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)] tabular-nums">
            <strong>Actual:</strong> {formatMinorCurrency(actualSpendMinor, currency)} ·{" "}
            <strong>Projected (planned/reserved):</strong>{" "}
            {formatMinorCurrency(projectedSpendMinor, currency)}
          </p>
        </div>
        <Link
          href="/finance"
          className="inline-flex min-h-[38px] items-center rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-elevated)] px-3.5 text-xs font-extrabold hover:bg-[#BAFCA2] hover:text-[#111111]"
        >
          Open Finance →
        </Link>
      </EditorialCard>

      {/* Cohesive /life Sub-routes */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {subLinks.map((card) => {
          const Icon = card.icon;
          return (
            <EditorialCard key={card.href} className="flex flex-col justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-base font-extrabold">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {card.title}
                </h2>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  {card.desc}
                </p>
              </div>
              <Link
                href={card.href}
                className="inline-flex min-h-[38px] w-fit items-center rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-elevated)] px-3.5 text-xs font-extrabold hover:bg-[#FDFD96] hover:text-[#111111]"
              >
                {card.cta}
              </Link>
            </EditorialCard>
          );
        })}
      </div>

      <EditorialCard className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <HeartPulse className="h-5 w-5 shrink-0" aria-hidden="true" />
          <p className="text-xs text-[var(--text-secondary)]">
            Wellness, meals, hydration, and Assistant (Local Parser / optional BYOK) stay synced in one place.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/nutrition" className="text-xs font-extrabold underline">
            Wellness
          </Link>
          <Link href="/assistant" className="text-xs font-extrabold underline">
            Assistant
          </Link>
        </div>
      </EditorialCard>
    </div>
  );
}
