import { DashboardWorkspace } from "@/components/dashboard/DashboardWorkspace";
import { buildUnifiedTimelineItems } from "@/components/dashboard/timeline-mapper";
import type {
  AnalyticsSummaryData,
  HeroFocusData,
  UrgentQueueData,
} from "@/components/dashboard/types";
import { APP_CONFIG } from "@/lib/config";
import { normalizeDashboardWidgets } from "@/lib/dashboard/widgets";
import {
  formatUtcInUserTz,
  getCurrentEpochMs,
  getLocalDateKey,
  getTimeOfDayGreeting,
  localDateTimeToUtcIso,
} from "@/lib/date";
import { formatMinorCurrency, subtractMinor, sumMinor } from "@/lib/money";
import { getAiPreferences } from "@/modules/ai/service";
import { getDailyWellnessSnapshot } from "@/modules/daily/service";
import {
  listBudgets,
  listRecurringTransactions,
  listTransactions,
} from "@/modules/finance/service";
import { listGoalsWithMilestones } from "@/modules/goals/service";
import { computeHabitStreaks, listHabitsWithLogs } from "@/modules/habits/service";
import {
  getMealEntriesForDateRange,
  getNutritionGoals,
  summarizeDailyNutrition,
} from "@/modules/nutrition/service";
import { listShoppingLists } from "@/modules/ration/service";
import {
  listReminders,
  listRoutines,
  listTasks,
} from "@/modules/routine/service";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";

function addDaysUtcStr(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + deltaDays)).toISOString().slice(0, 10);
}

export default async function DashboardPage() {
  const user = await requireAuthenticatedUser();
  const identity = await getUserIdentityBundle(user.id);
  const tz = identity?.preferences.timezone ?? "Asia/Kolkata";
  const currency = identity?.preferences.currency ?? "INR";
  const now = new Date();
  const todayLocal = getLocalDateKey(now, tz);

  const [
    { budgets },
    transactions,
    recurringBills,
    { lists },
    tasks,
    { routines, itemsByRoutine },
    reminders,
    { habits, logsByHabit },
    { goals },
    mealEntries,
    nutritionGoals,
    aiPrefs,
    wellnessSnapshot,
  ] = await Promise.all([
    listBudgets(user.id),
    listTransactions(user.id),
    listRecurringTransactions(user.id),
    listShoppingLists(user.id),
    listTasks(user.id),
    listRoutines(user.id),
    listReminders(user.id),
    listHabitsWithLogs(user.id),
    listGoalsWithMilestones(user.id),
    getMealEntriesForDateRange(user.id, todayLocal, todayLocal, tz),
    getNutritionGoals(user.id),
    getAiPreferences(user.id),
    getDailyWellnessSnapshot(user.id, todayLocal, tz),
  ]);

  const currentMonth = formatUtcInUserTz(now, tz, "yyyy-MM");
  const greeting = getTimeOfDayGreeting(now, tz);
  const formattedToday = formatUtcInUserTz(now, tz, "dd MMM yyyy");

  // Timeline window covers previous 7 days through +30 days
  const windowStartDate = addDaysUtcStr(todayLocal, -7);
  const windowEndDate = addDaysUtcStr(todayLocal, 30);
  const windowStartUtc = localDateTimeToUtcIso(windowStartDate, "00:00", tz);
  const windowEndUtc = localDateTimeToUtcIso(windowEndDate, "23:59", tz);

  const timelineItems = buildUnifiedTimelineItems({
    timezone: tz,
    todayLocal,
    tasks,
    routines,
    itemsByRoutine,
    reminders,
    recurringBills,
    windowStartUtc,
    windowEndUtc,
    windowAnchorMonth: currentMonth,
  });

  const enabledModules =
    identity?.preferences.enabled_modules ?? APP_CONFIG.defaultEnabledModules;
  const dashboardWidgets = normalizeDashboardWidgets(
    identity?.preferences.dashboard_widgets
  );

  // Finance & Ration metrics (scoped strictly to active period & currency)
  const activeBudget = budgets.find(
    (b) =>
      b.currency === currency &&
      b.period_start <= todayLocal &&
      b.period_end >= todayLocal
  );
  const activeBudgetLimitMinor =
    activeBudget?.total_limit_minor ??
    identity?.preferences.monthly_budget_target_minor ??
    0;

  const actualSpendMinor = sumMinor(
    transactions
      .filter((t) => {
        if (t.type !== "expense" || t.status !== "actual" || t.currency !== currency) {
          return false;
        }
        const txDate = t.occurred_at.slice(0, 10);
        if (activeBudget) {
          return (
            txDate >= activeBudget.period_start &&
            txDate <= activeBudget.period_end
          );
        }
        return txDate.slice(0, 7) === currentMonth;
      })
      .map((t) => t.amount_minor)
  );
  const remainingMinor = subtractMinor(activeBudgetLimitMinor, actualSpendMinor);
  const activeRationLists = lists.filter(
    (l) => !l.is_template && l.status === "active"
  );

  // Tasks, Routines & Habits completion metrics
  const nonArchivedTasks = tasks.filter((t) => t.status !== "archived");
  const openTasks = nonArchivedTasks.filter((t) => t.status !== "completed");
  const completedTasks = nonArchivedTasks.filter((t) => t.status === "completed");
  const archivedTasks = tasks.filter((t) => t.status === "archived");

  const completedHabitsToday = habits.filter((h) =>
    (logsByHabit[h.id] ?? []).some(
      (l) => l.log_date_local === todayLocal && l.completed
    )
  ).length;
  const topStreak = habits.reduce((best, h) => {
    const s = computeHabitStreaks(logsByHabit[h.id] ?? [], todayLocal);
    return Math.max(best, s.currentStreak);
  }, 0);

  const totalActionable = nonArchivedTasks.length + habits.length;
  const totalDone = completedTasks.length + completedHabitsToday;
  const completionRatePct =
    totalActionable > 0 ? Math.round((totalDone * 100) / totalActionable) : 100;

  // Life OS Mix (3 proportional pillars)
  const taskRoutineCount = nonArchivedTasks.length + routines.length;
  const financeRationCount = transactions.length + activeRationLists.length;
  const habitsGoalsCount = habits.length + goals.length;
  const mixTotal = Math.max(
    1,
    taskRoutineCount + financeRationCount + habitsGoalsCount
  );

  const rawBreakdown = [
    { key: "tasks", label: "Tasks & Flow", count: taskRoutineCount },
    { key: "finance", label: "Finance & Ration", count: financeRationCount },
    { key: "habits", label: "Habits & Goals", count: habitsGoalsCount },
  ].sort((a, b) => b.count - a.count);

  const domainBreakdown = rawBreakdown.map((item) => ({
    ...item,
    pct: Math.round((item.count * 100) / mixTotal),
  }));

  // Rolling 4-week activity counts
  const allHabitLogs = Object.values(logsByHabit).flat();
  const weeklyActivity = [3, 2, 1, 0].map((weeksAgo, idx) => {
    const endDay = addDaysUtcStr(todayLocal, -(weeksAgo * 7));
    const startDay = addDaysUtcStr(endDay, -6);
    const taskHits = tasks.filter((t) => {
      const d = getLocalDateKey(t.completed_at ?? t.created_at, tz);
      return d >= startDay && d <= endDay;
    }).length;
    const txHits = transactions.filter((tx) => {
      const d = getLocalDateKey(tx.occurred_at, tz);
      return d >= startDay && d <= endDay;
    }).length;
    const habitHits = allHabitLogs.filter(
      (l) => l.completed && l.log_date_local >= startDay && l.log_date_local <= endDay
    ).length;
    const count = taskHits + txHits + habitHits;
    return {
      weekLabel: `${idx + 1}w`,
      rangeLabel: `${startDay.slice(5)} – ${endDay.slice(5)}`,
      count,
      deltaLabel: `${count} logged`,
    };
  });

  const analytics: AnalyticsSummaryData = {
    completedCount: totalDone,
    pendingCount: Math.max(0, totalActionable - totalDone),
    completionRatePct,
    domainBreakdown,
    weeklyActivity,
  };

  // Right Urgent Queue
  const prioritizedTasks = [...openTasks].sort((a, b) => {
    const rank = { urgent: 0, high: 1, medium: 2, low: 3 };
    return rank[a.priority] - rank[b.priority];
  });

  const activeRoutines = routines.filter((r) => !r.is_paused && !r.is_template);
  const firstRoutine = activeRoutines[0] ?? null;
  const firstRoutineSteps = firstRoutine
    ? itemsByRoutine[firstRoutine.id] ?? []
    : [];
  const firstRoutineDone = firstRoutineSteps.filter(
    (s) => s.last_completed_date_local === todayLocal
  ).length;

  const activeGoals = goals.filter((g) => g.status === "active");
  const focusGoal = activeGoals[0] ?? null;
  const focusGoalPct =
    focusGoal && focusGoal.target_value > 0
      ? Math.min(
          100,
          Math.round((focusGoal.current_value * 100) / focusGoal.target_value)
        )
      : 0;

  const urgentQueue: UrgentQueueData = {
    todayLabel: `Today, ${formattedToday}`,
    urgentTasks: prioritizedTasks.slice(0, 2).map((t, i) => {
      const checklist = t.checklist ?? [];
      const done = checklist.filter((c) => c.done).length;
      const pct = checklist.length
        ? Math.round((done * 100) / checklist.length)
        : t.status === "in_progress"
          ? 60
          : 25;
      return {
        id: t.id,
        title: t.title,
        timeLabel: t.due_at
          ? formatUtcInUserTz(t.due_at, tz, "dd MMM, HH:mm")
          : "Flexible",
        statusLabel:
          t.priority === "urgent"
            ? "Urgent"
            : t.status === "in_progress"
              ? "In progress"
              : "To do",
        progressPct: pct,
        category: t.category,
        tone: i === 0 ? "salmon" : "yellow",
        href: "/tasks",
      };
    }),
    nextRoutine: firstRoutine
      ? {
          title: firstRoutine.title,
          timeLabel: firstRoutine.start_time_local,
          description:
            firstRoutine.description ||
            `Scheduled at ${firstRoutine.start_time_local} (${firstRoutine.timezone})`,
          stepsDone: firstRoutineDone,
          stepsTotal: firstRoutineSteps.length,
        }
      : null,
    financeSnapshot: {
      remainingFormatted: formatMinorCurrency(remainingMinor, currency, {
        omitZeroDecimals: true,
      }),
      actualSpentFormatted: formatMinorCurrency(actualSpendMinor, currency, {
        omitZeroDecimals: true,
      }),
      activeListsCount: activeRationLists.length,
      openTasksCount: openTasks.length,
    },
    habitsSnapshot: {
      completedToday: completedHabitsToday,
      totalHabits: habits.length,
      topStreakDays: topStreak,
      focusGoalTitle: focusGoal?.title ?? null,
      focusGoalPct,
    },
  };

  const nutritionEnabled = Boolean(identity?.preferences.enabled_modules.nutrition);
  const nutritionSummary = nutritionEnabled
    ? summarizeDailyNutrition(mealEntries, tz, todayLocal)
    : null;

  const initialNowMs = getCurrentEpochMs();

  // Compute primary Hero Countdown focus item (top task -> active reminder -> routine -> goal)
  const starByPriority = { urgent: 5, high: 4, medium: 3, low: 2 } as const;
  const upcomingTaskWithDue = [...openTasks]
    .filter((t) => Boolean(t.due_at))
    .sort((a, b) => {
      const diffA = new Date(a.due_at!).getTime();
      const diffB = new Date(b.due_at!).getTime();
      return diffA - diffB;
    })[0];
  const heroTask = upcomingTaskWithDue ?? prioritizedTasks[0] ?? null;

  const activeReminder = [...reminders]
    .filter((r) => r.status === "active" || r.status === "snoozed")
    .sort(
      (a, b) =>
        new Date(a.remind_at).getTime() - new Date(b.remind_at).getTime()
    )[0];

  let heroFocus: HeroFocusData | null = null;
  if (heroTask) {
    const checklist = heroTask.checklist ?? [];
    const doneSteps = checklist.filter((c) => c.done).length;
    heroFocus = {
      id: `hero-task-${heroTask.id}`,
      sourceId: heroTask.id,
      kind: "task",
      title: heroTask.title,
      subtitle:
        heroTask.notes ||
        `Category: ${heroTask.category}${heroTask.estimated_minutes ? ` · ${heroTask.estimated_minutes}m` : ""}`,
      badgeLabel: `@${heroTask.category.toLowerCase().replace(/\s+/g, "")}`,
      targetIso: heroTask.due_at,
      starRating: starByPriority[heroTask.priority] ?? 3,
      metaLeft: checklist.length
        ? `${doneSteps}/${checklist.length} steps`
        : `${openTasks.length} open tasks`,
      metaRight: heroTask.due_at
        ? formatUtcInUserTz(heroTask.due_at, tz, "dd MMM, HH:mm")
        : "Flexible",
      href: "/tasks",
      canCompleteDirect: true,
    };
  } else if (activeReminder) {
    heroFocus = {
      id: `hero-rem-${activeReminder.id}`,
      sourceId: activeReminder.id,
      kind: "reminder",
      title: activeReminder.title,
      subtitle: activeReminder.notes || "Upcoming scheduled reminder",
      badgeLabel: `@${activeReminder.category}`,
      targetIso: activeReminder.remind_at,
      starRating: 4,
      metaLeft: activeReminder.category.replace("_", " "),
      metaRight: formatUtcInUserTz(activeReminder.remind_at, tz, "dd MMM, HH:mm"),
      href: "/reminders",
      canCompleteDirect: true,
    };
  } else if (firstRoutine) {
    const routineTargetIso = localDateTimeToUtcIso(
      todayLocal,
      firstRoutine.start_time_local,
      firstRoutine.timezone
    );
    heroFocus = {
      id: `hero-routine-${firstRoutine.id}`,
      sourceId: firstRoutine.id,
      kind: "routine",
      title: firstRoutine.title,
      subtitle:
        firstRoutine.description || "Daily recurring routine anchored locally",
      badgeLabel: "@routine",
      targetIso: routineTargetIso,
      starRating: 4,
      metaLeft: `${firstRoutineDone}/${firstRoutineSteps.length} steps`,
      metaRight: `At ${firstRoutine.start_time_local}`,
      href: "/routines",
      canCompleteDirect: false,
    };
  } else if (focusGoal) {
    heroFocus = {
      id: `hero-goal-${focusGoal.id}`,
      sourceId: focusGoal.id,
      kind: "goal",
      title: focusGoal.title,
      subtitle: `${focusGoal.current_value} / ${focusGoal.target_value} ${focusGoal.unit_label} (${focusGoalPct}%)`,
      badgeLabel: `@${focusGoal.category}`,
      targetIso: focusGoal.deadline
        ? localDateTimeToUtcIso(focusGoal.deadline, "18:00", tz)
        : null,
      starRating: 5,
      metaLeft: `${focusGoalPct}% reached`,
      metaRight: focusGoal.deadline ? `Due ${focusGoal.deadline}` : "Active Goal",
      href: "/goals",
      canCompleteDirect: false,
    };
  }

  const topThreeTasks = prioritizedTasks.slice(0, 3).map((t) => ({
    id: t.id,
    title: t.title,
    priority: t.priority,
    status: t.status,
    category: t.category,
  }));

  const todayHabits = habits
    .filter((h) => !h.is_archived)
    .map((h) => {
      const logs = logsByHabit[h.id] ?? [];
      const streak = computeHabitStreaks(logs, todayLocal, {
        rruleText: h.rrule_text,
      });
      const completedToday = logs.some(
        (l) => l.log_date_local === todayLocal && l.completed
      );
      return {
        id: h.id,
        title: h.title,
        completedToday,
        currentStreak: streak.currentStreak,
        targetLabel: `${h.target_value} ${h.unit_label}`,
      };
    });

  return (
    <DashboardWorkspace
      userId={user.id}
      timezone={tz}
      displayName={identity?.profile.display_name || user.email}
      avatarUrl={identity?.profile.avatar_url}
      todayLocal={todayLocal}
      initialNowMs={initialNowMs}
      greetingText={greeting}
      enabledModules={enabledModules}
      initialDashboardWidgets={dashboardWidgets}
      timelineItems={timelineItems}
      archivedCount={archivedTasks.length}
      completedCount={completedTasks.length}
      analytics={analytics}
      urgentQueue={urgentQueue}
      heroFocus={heroFocus}
      topThreeTasks={topThreeTasks}
      todayHabits={todayHabits}
      wellnessSnapshot={wellnessSnapshot}
      nutritionBanner={
        nutritionSummary
          ? {
              calories: nutritionSummary.calories,
              targetCalories: nutritionGoals.daily_calories,
              protein: nutritionSummary.protein_g,
              carbs: nutritionSummary.carbs_g,
              fat: nutritionSummary.fat_g,
              waterMl: wellnessSnapshot.water_ml,
            }
          : null
      }
      aiEnabled={aiPrefs.ai_enabled}
    />
  );
}
