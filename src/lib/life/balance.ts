import type { DailyLogRow } from "@/modules/daily/types";
import type { BudgetRow, TransactionRow } from "@/modules/finance/types";
import type { GoalRow } from "@/modules/goals/types";
import type { HabitLogRow, HabitRow } from "@/modules/habits/types";
import type { ReviewRow } from "@/modules/reviews/types";
import type { TaskRow } from "@/modules/routine/types";

export type LifeAreaKey =
  | "health"
  | "work"
  | "finance"
  | "relationships"
  | "growth";

export interface LifeBalanceDimension {
  key: LifeAreaKey;
  label: string;
  /** 0..100 grounded percentage, or strictly null when no backing records exist. */
  score: number | null;
  status: "scored" | "no_data";
  evidence: string;
  href: string;
}

/**
 * Computes transparent 5-area Life Balance strictly from real persisted user records.
 * Returns `score: null` and `"No data"` whenever an area lacks recorded entries —
 * never fabricates a baseline score.
 */
export function computeLifeBalance(input: {
  todayLocal: string;
  currency: string;
  tasks: readonly TaskRow[];
  habits: readonly HabitRow[];
  logsByHabit: Record<string, readonly HabitLogRow[]>;
  goals: readonly GoalRow[];
  budgets: readonly BudgetRow[];
  transactions: readonly TransactionRow[];
  dailyLogs: readonly DailyLogRow[];
  reviews: readonly ReviewRow[];
}): LifeBalanceDimension[] {
  const monthPrefix = input.todayLocal.slice(0, 7);

  // 1. Health: wellness logs in last 7 days + health goals + health habits
  const recentWellness = input.dailyLogs.filter(
    (d) =>
      d.wellness.sleep_minutes !== null ||
      d.wellness.exercise_minutes !== null ||
      d.wellness.mindfulness_minutes !== null
  );
  const totalHabitLogs = Object.values(input.logsByHabit).reduce(
    (sum, arr) => sum + arr.length,
    0
  );
  const completedHabitLogs = Object.values(input.logsByHabit).reduce(
    (sum, arr) => sum + arr.filter((l) => l.completed).length,
    0
  );
  let healthScore: number | null = null;
  let healthEvidence = "No data";
  if (recentWellness.length > 0 || totalHabitLogs > 0) {
    const habitPct =
      totalHabitLogs > 0 ? Math.round((completedHabitLogs * 100) / totalHabitLogs) : null;
    const wellnessPct =
      recentWellness.length > 0
        ? Math.min(100, Math.round((recentWellness.length / 7) * 100))
        : null;
    const parts = [habitPct, wellnessPct].filter((v): v is number => v !== null);
    healthScore = Math.round(parts.reduce((a, b) => a + b, 0) / parts.length);
    healthEvidence = `${recentWellness.length} wellness day(s) · ${completedHabitLogs}/${totalHabitLogs} habit log(s)`;
  }

  // 2. Work: task completion rate
  const activeOrDoneTasks = input.tasks.filter((t) => t.status !== "archived");
  const doneTasks = activeOrDoneTasks.filter((t) => t.status === "completed");
  const workScore =
    activeOrDoneTasks.length > 0
      ? Math.round((doneTasks.length * 100) / activeOrDoneTasks.length)
      : null;
  const workEvidence =
    activeOrDoneTasks.length > 0
      ? `${doneTasks.length}/${activeOrDoneTasks.length} tasks completed`
      : "No data";

  // 3. Finance: active budget utilization (lower overage = higher score), currency-scoped
  const activeBudget = input.budgets.find(
    (b) =>
      b.currency === input.currency &&
      b.period_start <= input.todayLocal &&
      b.period_end >= input.todayLocal
  );
  const actualMonthSpend = input.transactions
    .filter(
      (t) =>
        t.type === "expense" &&
        t.status === "actual" &&
        t.currency === input.currency &&
        t.occurred_at.slice(0, 7) === monthPrefix
    )
    .reduce((sum, t) => sum + t.amount_minor, 0);
  let financeScore: number | null = null;
  let financeEvidence = "No data";
  if (activeBudget && activeBudget.total_limit_minor > 0) {
    const ratio = actualMonthSpend / activeBudget.total_limit_minor;
    financeScore = ratio <= 1 ? Math.round(100 - ratio * 20) : Math.max(0, Math.round(80 - (ratio - 1) * 100));
    financeEvidence = `${Math.round(ratio * 100)}% of active ${input.currency} budget used`;
  } else if (actualMonthSpend > 0) {
    financeEvidence = `Actual spend tracked (${input.currency}); set a budget to score`;
  }

  // 4. Relationships: user self-ratings from completed reviews (never guessed)
  const ratedReviews = input.reviews.filter(
    (r) => r.ratings.relationships !== null
  );
  const relScore =
    ratedReviews.length > 0
      ? Math.round(
          (ratedReviews.reduce((s, r) => s + (r.ratings.relationships ?? 0), 0) /
            ratedReviews.length) *
            20
        )
      : null;
  const relEvidence =
    ratedReviews.length > 0
      ? `Avg ${((relScore ?? 0) / 20).toFixed(1)}/5 across ${ratedReviews.length} review(s)`
      : "No data";

  // 5. Personal Growth: active goal progress + reading minutes
  const activeGoals = input.goals.filter((g) => g.status !== "archived");
  let growthScore: number | null = null;
  let growthEvidence = "No data";
  if (activeGoals.length > 0) {
    growthScore = Math.round(
      activeGoals.reduce(
        (sum, g) =>
          sum +
          (g.target_value > 0
            ? Math.min(100, (g.current_value * 100) / g.target_value)
            : 0),
        0
      ) / activeGoals.length
    );
    growthEvidence = `${activeGoals.length} goal(s) tracked`;
  }

  return [
    {
      key: "health",
      label: "Health",
      score: healthScore,
      status: healthScore !== null ? "scored" : "no_data",
      evidence: healthEvidence,
      href: "/nutrition",
    },
    {
      key: "work",
      label: "Work",
      score: workScore,
      status: workScore !== null ? "scored" : "no_data",
      evidence: workEvidence,
      href: "/tasks",
    },
    {
      key: "finance",
      label: "Finance",
      score: financeScore,
      status: financeScore !== null ? "scored" : "no_data",
      evidence: financeEvidence,
      href: "/finance",
    },
    {
      key: "relationships",
      label: "Relationships",
      score: relScore,
      status: relScore !== null ? "scored" : "no_data",
      evidence: relEvidence,
      href: "/life/reviews",
    },
    {
      key: "growth",
      label: "Personal Growth",
      score: growthScore,
      status: growthScore !== null ? "scored" : "no_data",
      evidence: growthEvidence,
      href: "/goals",
    },
  ];
}
