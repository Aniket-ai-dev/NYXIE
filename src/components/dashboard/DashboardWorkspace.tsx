"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Calendar,
  CheckCircle2,
  Circle,
  Compass,
  Flame,
  Focus,
  Moon,
  SlidersHorizontal,
  Utensils,
} from "lucide-react";
import { apiMutate } from "@/lib/client/api";
import {
  getVisibleOrderedWidgets,
  normalizeDashboardWidgets,
  type DashboardWidgetId,
  type DashboardWidgetPref,
} from "@/lib/dashboard/widgets";
import { cn } from "@/lib/utils";
import {
  EditorialCard,
  EmptyState,
  StripedProgressBar,
} from "@/components/ui/primitives";
import { WellnessQuickStrip } from "@/components/nutrition/WellnessQuickStrip";
import type { DailyWellnessSnapshot } from "@/modules/daily/types";
import type { EnabledModulesMap } from "@/types/database";
import { AnalyticsStrip } from "./AnalyticsStrip";
import { CustomizeDashboardModal } from "./CustomizeDashboardModal";
import { DailyCheckoutModal } from "./DailyCheckoutModal";
import { FocusModeView } from "./FocusModeView";
import { HeroCountdownCard } from "./HeroCountdownCard";
import { WeekStripCalendar } from "./WeekStripCalendar";
import type {
  AnalyticsSummaryData,
  HeroFocusData,
  TimelineItem,
  UrgentQueueData,
} from "./types";

export interface DashboardHabitSummaryItem {
  id: string;
  title: string;
  completedToday: boolean;
  currentStreak: number;
  targetLabel: string;
}

export function DashboardWorkspace({
  userId = "guest",
  timezone,
  displayName,
  avatarUrl,
  todayLocal,
  initialNowMs,
  greetingText,
  enabledModules,
  initialDashboardWidgets,
  timelineItems,
  analytics,
  urgentQueue,
  heroFocus,
  topThreeTasks,
  todayHabits,
  wellnessSnapshot,
  nutritionBanner,
  aiEnabled,
}: {
  userId?: string;
  timezone: string;
  displayName: string;
  avatarUrl?: string | null;
  todayLocal: string;
  initialNowMs: number;
  greetingText: string;
  enabledModules: EnabledModulesMap;
  initialDashboardWidgets: DashboardWidgetPref[];
  timelineItems: TimelineItem[];
  archivedCount?: number;
  completedCount?: number;
  analytics: AnalyticsSummaryData;
  urgentQueue: UrgentQueueData;
  heroFocus: HeroFocusData | null;
  topThreeTasks?: Array<{
    id: string;
    title: string;
    priority: string;
    status: string;
    category: string;
  }>;
  todayHabits?: DashboardHabitSummaryItem[];
  wellnessSnapshot?: DailyWellnessSnapshot | null;
  nutritionBanner: {
    calories: number;
    targetCalories: number;
    protein: number;
    carbs: number;
    fat: number;
    waterMl?: number;
  } | null;
  aiEnabled: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const focusParam = searchParams.get("focus") === "1";
  const customizeParam = searchParams.get("customize") === "1";
  const [selectedDay, setSelectedDay] = useState(todayLocal);
  const [widgets, setWidgets] = useState<DashboardWidgetPref[]>(() =>
    normalizeDashboardWidgets(initialDashboardWidgets)
  );
  const [customizeOpen, setCustomizeOpen] = useState(customizeParam);
  const [lastCustomizeParam, setLastCustomizeParam] = useState(customizeParam);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<{
    text: string;
    tone: "status" | "alert";
  } | null>(null);

  if (customizeParam !== lastCustomizeParam) {
    setLastCustomizeParam(customizeParam);
    if (customizeParam) {
      setCustomizeOpen(true);
    }
  }

  useEffect(() => {
    const onOpen = () => setCustomizeOpen(true);
    window.addEventListener("nyxe:open-dashboard-customize", onOpen);
    return () =>
      window.removeEventListener("nyxe:open-dashboard-customize", onOpen);
  }, []);

  const eventDates = useMemo(() => {
    const dates = new Set<string>();
    for (const item of timelineItems) {
      if (item.status !== "archived") {
        dates.add(item.localDate);
      }
    }
    return Array.from(dates);
  }, [timelineItems]);

  const visibleWidgets = useMemo(
    () => getVisibleOrderedWidgets(widgets, enabledModules),
    [widgets, enabledModules]
  );

  const dayScheduleItems = useMemo(
    () =>
      timelineItems
        .filter((item) => item.localDate === selectedDay && item.status !== "archived")
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [timelineItems, selectedDay]
  );

  const top3 = topThreeTasks ?? [];
  const habits = todayHabits ?? [];
  const completedHabits = habits.filter((h) => h.completedToday).length;

  async function toggleTaskDone(id: string, currentlyDone: boolean) {
    setBusyId(id);
    setActionMsg(null);
    try {
      const res = await apiMutate(`/api/tasks/${id}`, {
        method: "PATCH",
        body: { status: currentlyDone ? "todo" : "completed" },
      });
      if (!res.ok) {
        setActionMsg({
          text: res.error ?? "Could not update task.",
          tone: "alert",
        });
        return;
      }
      setActionMsg({
        text: currentlyDone ? "Task reopened." : "Task completed.",
        tone: "status",
      });
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function toggleHabitDone(habit: DashboardHabitSummaryItem) {
    setBusyId(habit.id);
    setActionMsg(null);
    try {
      const res = await apiMutate(`/api/habits/${habit.id}/logs`, {
        method: "POST",
        body: {
          log_date_local: todayLocal,
          completed: !habit.completedToday,
          numeric_value: !habit.completedToday ? 1 : 0,
        },
      });
      if (!res.ok) {
        setActionMsg({
          text: res.error ?? "Could not update habit.",
          tone: "alert",
        });
        return;
      }
      setActionMsg({
        text: `${habit.title} marked ${!habit.completedToday ? "done" : "pending"}.`,
        tone: "status",
      });
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  function renderWidget(id: DashboardWidgetId) {
    switch (id) {
      case "top3": {
        const doneCount = top3.filter((t) => t.status === "completed").length;
        return (
          <section
            key="top3"
            data-widget-id="top3"
            data-tour-step="hero-countdown"
            aria-label="Daily Top 3"
            className="rounded-[20px] border-2 border-[var(--border-ink)] bg-[var(--surface-card)] p-4 sm:p-5 shadow-[3px_3px_0_var(--shadow-ink)] space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base sm:text-lg font-extrabold tracking-tight">
                  Daily Top 3
                </h2>
                <p className="text-xs font-semibold text-[var(--text-secondary)]">
                  {top3.length > 0
                    ? `${doneCount}/${top3.length} completed today`
                    : "Pick up to three meaningful priorities for today"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  href="/dashboard?focus=1"
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border-2 border-[#111111] bg-[#FDFD96] px-3 text-xs font-extrabold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#F4D738]"
                >
                  <Focus className="h-3.5 w-3.5" aria-hidden="true" />
                  Focus Mode
                </Link>
                <Link
                  href="/tasks"
                  className="inline-flex min-h-[36px] items-center rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-elevated)] px-3 text-xs font-bold hover:bg-[#FFB2EF] hover:text-[#111111]"
                >
                  Manage Tasks
                </Link>
              </div>
            </div>

            {top3.length > 0 ? (
              <ul className="space-y-2">
                {top3.map((task) => {
                  const done = task.status === "completed";
                  return (
                    <li
                      key={task.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border-[1.5px] border-[var(--border-ink)] bg-[var(--surface-elevated)] px-3.5 py-2.5"
                    >
                      <button
                        type="button"
                        disabled={busyId === task.id}
                        aria-label={`${done ? "Reopen" : "Complete"} ${task.title}`}
                        aria-pressed={done}
                        onClick={() => toggleTaskDone(task.id, done)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
                      >
                        {done ? (
                          <CheckCircle2
                            className="h-5 w-5 shrink-0 text-[#111111] fill-[#BAFCA2]"
                            aria-hidden="true"
                          />
                        ) : (
                          <Circle
                            className="h-5 w-5 shrink-0 text-[var(--text-primary)]"
                            aria-hidden="true"
                          />
                        )}
                        <span
                          className={cn(
                            "truncate text-sm font-bold",
                            done && "line-through text-[var(--text-muted)]"
                          )}
                        >
                          {task.title}
                        </span>
                      </button>
                      <span className="shrink-0 rounded-full border border-[#111111] bg-[#FFFDF7] px-2 py-0.5 text-[10px] font-bold uppercase text-[#111111]">
                        {task.priority}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState
                title="No priorities set yet"
                description="Use Quick Add (Ctrl+K) or open Tasks to choose today's Top 3."
                action={
                  <Link
                    href="/tasks"
                    className="inline-flex min-h-[40px] items-center rounded-xl border-2 border-[#111111] bg-[#F4D738] px-4 text-xs font-extrabold text-[#111111] shadow-[2px_2px_0_#111111]"
                  >
                    Open Tasks
                  </Link>
                }
              />
            )}
          </section>
        );
      }

      case "schedule":
        return (
          <section
            key="schedule"
            data-widget-id="schedule"
            data-tour-step="timeline"
            aria-label="Today's Schedule"
            className="rounded-[20px] border-2 border-[var(--border-ink)] bg-[var(--surface-card)] p-4 sm:p-5 shadow-[3px_3px_0_var(--shadow-ink)] space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-base sm:text-lg font-extrabold tracking-tight">
                  <Calendar className="h-4 w-4" aria-hidden="true" />
                  {selectedDay === todayLocal
                    ? "Today's Schedule"
                    : `Schedule · ${selectedDay}`}
                </h2>
                <p className="text-xs font-semibold text-[var(--text-secondary)]">
                  {dayScheduleItems.length} item(s) · {timezone}
                </p>
              </div>
              <Link
                href="/calendar"
                className="inline-flex min-h-[36px] items-center rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-elevated)] px-3 text-xs font-bold hover:bg-[#C4A1FF] hover:text-[#111111]"
              >
                Open Full Calendar →
              </Link>
            </div>

            {dayScheduleItems.length > 0 ? (
              <ul className="divide-y divide-[var(--border-subtle)]">
                {dayScheduleItems.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-12 shrink-0 text-xs font-extrabold tabular-nums text-[var(--text-secondary)]">
                        {item.startTime}
                      </span>
                      <div className="min-w-0">
                        <Link
                          href={item.href}
                          className="block truncate text-sm font-bold hover:underline"
                        >
                          {item.title}
                        </Link>
                        <p className="text-[11px] font-medium text-[var(--text-muted)]">
                          {item.category} · {item.durationMinutes}m
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full border border-[#111111] bg-[#FDFD96] px-2 py-0.5 text-[10px] font-bold uppercase text-[#111111]">
                      {item.kind}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                title="Clear schedule"
                description="Nothing scheduled on this day yet. Plan your week in Calendar."
                action={
                  <Link
                    href="/calendar"
                    className="inline-flex min-h-[40px] items-center rounded-xl border-2 border-[#111111] bg-[#87CEEB] px-4 text-xs font-extrabold text-[#111111] shadow-[2px_2px_0_#111111]"
                  >
                    Plan Calendar
                  </Link>
                }
              />
            )}
          </section>
        );

      case "habits":
        return (
          <section
            key="habits"
            data-widget-id="habits"
            aria-label="Habits Today"
            className="rounded-[20px] border-2 border-[var(--border-ink)] bg-[var(--surface-card)] p-4 sm:p-5 shadow-[3px_3px_0_var(--shadow-ink)] space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-base font-extrabold tracking-tight">
                  <Flame className="h-4 w-4" aria-hidden="true" />
                  Habits Today
                </h2>
                <p className="text-xs font-semibold text-[var(--text-secondary)]">
                  {habits.length > 0
                    ? `${completedHabits}/${habits.length} completed · Best streak ${urgentQueue.habitsSnapshot.topStreakDays}d`
                    : "Build consistent daily momentum"}
                </p>
              </div>
              <Link
                href="/habits"
                className="text-xs font-extrabold underline"
              >
                All Habits →
              </Link>
            </div>

            {habits.length > 0 ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {habits.slice(0, 6).map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    disabled={busyId === h.id}
                    aria-pressed={h.completedToday}
                    aria-label={`${h.title} — ${h.completedToday ? "completed" : "mark done"}`}
                    onClick={() => toggleHabitDone(h)}
                    className={cn(
                      "flex min-h-[44px] items-center justify-between gap-2 rounded-2xl border-2 border-[var(--border-ink)] px-3 py-2 text-left text-xs font-bold cursor-pointer",
                      h.completedToday
                        ? "bg-[#BAFCA2] text-[#111111]"
                        : "bg-[var(--surface-elevated)] text-[var(--text-primary)] hover:bg-[#FDFD96] hover:text-[#111111]"
                    )}
                  >
                    <span className="truncate">{h.title}</span>
                    <span className="shrink-0 tabular-nums font-extrabold">
                      {h.currentStreak}d
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-xs font-semibold text-[var(--text-muted)]">
                No habits configured yet.{" "}
                <Link href="/habits" className="underline font-extrabold">
                  Add your first habits →
                </Link>
              </p>
            )}
          </section>
        );

      case "wellness": {
        const pct =
          nutritionBanner && nutritionBanner.targetCalories > 0
            ? Math.min(
                100,
                Math.round(
                  (nutritionBanner.calories * 100) /
                    nutritionBanner.targetCalories
                )
              )
            : 0;
        return (
          <section
            key="wellness"
            data-widget-id="wellness"
            aria-label="Wellness and Nutrition"
            className="rounded-[20px] border-2 border-[var(--border-ink)] bg-[var(--surface-card)] p-4 sm:p-5 shadow-[3px_3px_0_var(--shadow-ink)] space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-extrabold tracking-tight">
                <Utensils className="h-4 w-4" aria-hidden="true" />
                Wellness & Nutrition
              </h2>
              <Link
                href="/nutrition"
                className="text-xs font-extrabold underline"
              >
                Open Wellness →
              </Link>
            </div>
            {wellnessSnapshot ? (
              <WellnessQuickStrip initial={wellnessSnapshot} compact />
            ) : null}
            {nutritionBanner ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold tabular-nums">
                  <span>
                    {nutritionBanner.calories} / {nutritionBanner.targetCalories}{" "}
                    kcal ({pct}%)
                  </span>
                  <span>
                    P {nutritionBanner.protein}g · C {nutritionBanner.carbs}g · F{" "}
                    {nutritionBanner.fat}g
                  </span>
                </div>
                <StripedProgressBar valuePct={pct} />
              </div>
            ) : !wellnessSnapshot ? (
              <p className="text-xs font-semibold text-[var(--text-muted)]">
                Nutrition module is disabled. Enable it anytime in Settings.
              </p>
            ) : null}
          </section>
        );
      }

      case "checkout":
        return (
          <section
            key="checkout"
            data-widget-id="checkout"
            aria-label="Daily Check-Out"
            className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border-2 border-[var(--border-ink)] bg-[var(--surface-card)] p-4 shadow-[3px_3px_0_var(--shadow-ink)]"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <Moon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-extrabold">Daily Check-Out</h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Close out {todayLocal}: review wins, mood, and tomorrow&apos;s focus.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCheckoutOpen(true)}
                className="inline-flex min-h-[38px] items-center rounded-xl border-2 border-[#111111] bg-[#F4D738] px-3.5 text-xs font-extrabold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#FFDB58] cursor-pointer"
              >
                Start Check-Out
              </button>
              <Link
                href="/life/reviews"
                className="inline-flex min-h-[38px] items-center rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-elevated)] px-3.5 text-xs font-extrabold hover:bg-[#C4A1FF] hover:text-[#111111]"
              >
                Weekly Review
              </Link>
            </div>
          </section>
        );

      case "secondary":
        return (
          <div key="secondary" data-widget-id="secondary" className="space-y-4">
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
              <div data-tour-step="analytics">
                <AnalyticsStrip data={analytics} />
              </div>
              <div className="space-y-4">
                <HeroCountdownCard
                  focus={heroFocus}
                  displayName={displayName}
                  avatarUrl={avatarUrl}
                  initialNowMs={initialNowMs}
                />
                <EditorialCard className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="flex items-center gap-1.5 text-sm font-extrabold">
                      <Compass className="h-4 w-4" aria-hidden="true" />
                      Life & Finance Pulse
                    </h3>
                    <Link href="/life" className="text-xs font-extrabold underline">
                      Life Hub →
                    </Link>
                  </div>
                  {enabledModules.finance ? (
                    <p className="text-xs text-[var(--text-secondary)] tabular-nums">
                      Budget left:{" "}
                      <strong>
                        {urgentQueue.financeSnapshot.remainingFormatted}
                      </strong>{" "}
                      · Spent:{" "}
                      <strong>
                        {urgentQueue.financeSnapshot.actualSpentFormatted}
                      </strong>
                    </p>
                  ) : null}
                  <p className="text-xs text-[var(--text-secondary)]">
                    Assistant:{" "}
                    <Link href="/assistant" className="underline font-bold">
                      {aiEnabled ? "AI Ready (BYOK)" : "Local Parser (Manual Mode)"}
                    </Link>
                  </p>
                </EditorialCard>
              </div>
            </div>
          </div>
        );
    }
  }

  if (focusParam) {
    const nextItem = dayScheduleItems.find((i) => i.status !== "completed");
    return (
      <FocusModeView
        userId={userId}
        todayLocal={todayLocal}
        topThreeTasks={top3}
        nextScheduledLabel={
          nextItem ? `${nextItem.startTime} · ${nextItem.title}` : null
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Compact Greeting + Week Strip + Single Customize Trigger */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
            {greetingText}, {displayName.split(" ")[0] || "there"}
          </h1>
          <p className="text-xs font-semibold text-[var(--text-secondary)]">
            {urgentQueue.todayLabel} · {timezone}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCustomizeOpen(true)}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-card)] px-3.5 text-xs font-extrabold shadow-[2px_2px_0_var(--shadow-ink)] hover:bg-[#FDFD96] hover:text-[#111111] cursor-pointer"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          Customize
        </button>
      </div>

      {actionMsg ? (
        <div
          role={actionMsg.tone === "alert" ? "alert" : "status"}
          aria-live={actionMsg.tone === "alert" ? "assertive" : "polite"}
          className={cn(
            "rounded-xl border-2 border-[#111111] px-3.5 py-2 text-xs font-bold text-[#111111]",
            actionMsg.tone === "alert" ? "bg-[#FFB2EF]" : "bg-[#BAFCA2]"
          )}
        >
          {actionMsg.text}
        </div>
      ) : null}

      <div data-tour-step="week-strip">
        <WeekStripCalendar
          todayLocal={todayLocal}
          selectedDay={selectedDay}
          onSelectDay={setSelectedDay}
          eventDates={eventDates}
        />
      </div>

      {/* User-ordered, visibility-filtered canonical widgets */}
      <div className="space-y-4">
        {visibleWidgets.length > 0 ? (
          visibleWidgets.map((w) => renderWidget(w.id))
        ) : (
          <EmptyState
            title="All dashboard cards are hidden"
            description="Your modules, reminders, and saved data remain active."
            action={
              <button
                type="button"
                onClick={() => setCustomizeOpen(true)}
                className="inline-flex min-h-[40px] items-center rounded-xl border-2 border-[#111111] bg-[#F4D738] px-4 text-xs font-extrabold text-[#111111] shadow-[2px_2px_0_#111111] cursor-pointer"
              >
                Customize Dashboard
              </button>
            }
          />
        )}
      </div>

      <CustomizeDashboardModal
        open={customizeOpen}
        onClose={() => setCustomizeOpen(false)}
        widgets={widgets}
        enabledModules={enabledModules}
        onSaved={(next) => setWidgets(normalizeDashboardWidgets(next))}
      />

      <DailyCheckoutModal
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        todayLocal={todayLocal}
        onSaved={() => {
          setActionMsg({
            text: `Daily check-out saved for ${todayLocal}.`,
            tone: "status",
          });
          router.refresh();
        }}
      />
    </div>
  );
}
