"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { HelpCircle, Plus, Sparkles, Utensils, Wallet } from "lucide-react";
import { BrutalPromoBanner } from "@/components/ui/primitives";
import { AnalyticsStrip } from "./AnalyticsStrip";
import { HeroCountdownCard } from "./HeroCountdownCard";
import { TimelineCanvas } from "./TimelineCanvas";
import { UrgentQueuePanel } from "./UrgentQueuePanel";
import { WeekStripCalendar } from "./WeekStripCalendar";
import type {
  AnalyticsSummaryData,
  HeroFocusData,
  TimelineItem,
  UrgentQueueData,
} from "./types";

export function DashboardWorkspace({
  timezone,
  displayName,
  avatarUrl,
  todayLocal,
  initialNowMs,
  greetingText,
  timelineItems,
  archivedCount,
  completedCount,
  analytics,
  urgentQueue,
  heroFocus,
  nutritionBanner,
  aiEnabled,
}: {
  timezone: string;
  displayName: string;
  avatarUrl?: string | null;
  todayLocal: string;
  initialNowMs: number;
  greetingText: string;
  timelineItems: TimelineItem[];
  archivedCount: number;
  completedCount: number;
  analytics: AnalyticsSummaryData;
  urgentQueue: UrgentQueueData;
  heroFocus: HeroFocusData | null;
  nutritionBanner: {
    calories: number;
    targetCalories: number;
    protein: number;
    carbs: number;
    fat: number;
  } | null;
  aiEnabled: boolean;
}) {
  const [selectedDay, setSelectedDay] = useState(todayLocal);

  const eventDates = useMemo(() => {
    const dates = new Set<string>();
    for (const item of timelineItems) {
      if (item.status !== "archived") {
        dates.add(item.localDate);
      }
    }
    return Array.from(dates);
  }, [timelineItems]);

  return (
    <div className="space-y-4">
      {/* Neo-Brutalist Responsive Grid:
          Mobile (< xl): WeekStrip -> HeroCountdown -> PromoBanner -> UrgentQueue -> Timeline -> Analytics
          Desktop (>= xl): Left [WeekStrip + Timeline + Analytics], Right [HeroCountdown + PromoBanner + UrgentQueue] */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_356px] xl:grid-rows-[auto_1fr] xl:items-start">
        {/* Slot 1: Interactive Week Strip Calendar */}
        <div
          data-tour-step="week-strip"
          className="min-w-0 xl:col-start-1 xl:row-start-1"
        >
          <WeekStripCalendar
            todayLocal={todayLocal}
            selectedDay={selectedDay}
            onSelectDay={setSelectedDay}
            eventDates={eventDates}
          />
        </div>

        {/* Slot 2: Hero Countdown + Lime Promo Banner + Priority Queue */}
        <div className="min-w-0 space-y-4 xl:col-start-2 xl:row-start-1 xl:row-span-2">
          <div data-tour-step="hero-countdown">
            <HeroCountdownCard
              focus={heroFocus}
              displayName={displayName}
              avatarUrl={avatarUrl}
              initialNowMs={initialNowMs}
            />
          </div>

          <div data-tour-step="promo-banner">
            <BrutalPromoBanner
              tone="mint"
              title="Track today's spending or rations"
              subtitle={`Budget left: ${urgentQueue.financeSnapshot.remainingFormatted} · ${urgentQueue.financeSnapshot.activeListsCount} active list(s)`}
              action={
                <Link
                  href="/finance/transactions/new"
                  className="inline-flex min-h-[40px] w-full sm:w-auto items-center justify-center rounded-xl border-2 border-[#111111] bg-[#F4D738] px-4 text-xs font-extrabold uppercase tracking-wide text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#FFDB58] brutal-press"
                >
                  Log Expense
                </Link>
              }
            />
          </div>

          <div data-tour-step="urgent-queue">
            <UrgentQueuePanel data={urgentQueue} />
          </div>
        </div>

        {/* Slot 3: Unified Timeline Explorer + Analytics Strip */}
        <div className="min-w-0 space-y-4 xl:col-start-1 xl:row-start-2">
          <div data-tour-step="timeline">
            <TimelineCanvas
              timezone={timezone}
              displayName={displayName}
              todayLocal={todayLocal}
              selectedDayProp={selectedDay}
              onSelectDayProp={setSelectedDay}
              items={timelineItems}
              archivedCount={archivedCount}
              completedCount={completedCount}
              showGreetingChip
              greetingText={greetingText}
            />
          </div>
          <div data-tour-step="analytics">
            <AnalyticsStrip data={analytics} />
          </div>
        </div>
      </div>

      {/* Neo-Brutalist Quick-Action Footer Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border-2 border-[var(--border-ink)] bg-[var(--surface-card)] px-4 py-3 text-xs shadow-[3px_3px_0_var(--shadow-ink)]">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/finance/transactions/new"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border-2 border-[#111111] bg-[#F4D738] px-3.5 font-bold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#FFDB58] brutal-press"
          >
            <Plus className="h-3.5 w-3.5" /> Add Expense
          </Link>
          <Link
            href="/tasks"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-elevated)] px-3.5 font-bold text-[var(--text-primary)] shadow-[2px_2px_0_var(--shadow-ink)] hover:bg-[#FFB2EF] hover:text-[#111111] brutal-press"
          >
            <Plus className="h-3.5 w-3.5" /> Add Task
          </Link>
          <Link
            href="/ration/lists"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-elevated)] px-3.5 font-bold text-[var(--text-primary)] shadow-[2px_2px_0_var(--shadow-ink)] hover:bg-[#BAFCA2] hover:text-[#111111] brutal-press"
          >
            <Plus className="h-3.5 w-3.5" /> Add Grocery
          </Link>
          <Link
            href="/habits"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-elevated)] px-3.5 font-bold text-[var(--text-primary)] shadow-[2px_2px_0_var(--shadow-ink)] hover:bg-[#C4A1FF] hover:text-[#111111] brutal-press"
          >
            <Plus className="h-3.5 w-3.5" /> Log Habit
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[#111111]">
          {nutritionBanner ? (
            <Link
              href="/nutrition"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border-[1.5px] border-[#111111] bg-[#BAFCA2] px-3 py-1 font-bold hover:bg-[#90EE90]"
            >
              <Utensils className="h-3.5 w-3.5" />
              <span className="tabular-nums">
                {nutritionBanner.calories}/{nutritionBanner.targetCalories} kcal
              </span>
            </Link>
          ) : null}
          <Link
            href="/finance"
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border-[1.5px] border-[#111111] bg-[#A7DBD8] px-3 py-1 font-bold hover:bg-[#69D2E7]"
          >
            <Wallet className="h-3.5 w-3.5" />
            <span>Finance Overview</span>
          </Link>
          <Link
            href="/assistant"
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border-[1.5px] border-[#111111] bg-[#E3DFF2] px-3 py-1 font-bold hover:bg-[#C4A1FF]"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{aiEnabled ? "AI Ready (BYOK)" : "Manual Mode"}</span>
          </Link>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent("nyxe:start-tour"))}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border-[1.5px] border-[#111111] bg-[#FDFD96] px-3 py-1 font-extrabold hover:bg-[#F4D738] cursor-pointer"
          >
            <HelpCircle className="h-3.5 w-3.5" />
            <span>Interactive Guide</span>
          </button>
        </div>
      </div>
    </div>
  );
}
