"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Bell, Flame, Plus, Sparkles, Wallet } from "lucide-react";
import { PastelCard, StripedProgressBar } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import type { UrgentQueueData } from "./types";

type QueueFilter = "all" | "tasks" | "routine" | "finance" | "habits";

export function UrgentQueuePanel({ data }: { data: UrgentQueueData }) {
  const [filter, setFilter] = useState<QueueFilter>("all");

  const filterChips: Array<{
    key: QueueFilter;
    label: string;
    dot: string;
  }> = [
    { key: "tasks", label: "Tasks", dot: "bg-[#BAFCA2]" },
    { key: "finance", label: "Finance", dot: "bg-[#69D2E7]" },
    { key: "habits", label: "Habits", dot: "bg-[#C4A1FF]" },
  ];

  const primaryTask = data.urgentTasks[0];
  const secondaryTask = data.urgentTasks[1];

  const totalQueueCount =
    data.urgentTasks.length +
    (data.nextRoutine ? 1 : 0) +
    (data.financeSnapshot.activeListsCount > 0 ? 1 : 0) +
    (data.habitsSnapshot.totalHabits > 0 ? 1 : 0);

  return (
    <aside className="flex flex-col gap-3.5 rounded-[22px] border-2 border-[var(--border-ink)] bg-[var(--surface-card)] p-4 sm:p-5 text-[var(--text-primary)] shadow-[4px_4px_0_var(--shadow-ink)]">
      {/* Top Filter Chips & Today Date */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Focus Filter
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#111111] bg-[#FDFD96] px-2.5 py-0.5 font-extrabold text-[#111111]">
            <span className="h-2 w-2 rounded-full border border-[#111111] bg-[#FF6B6B]" />
            {data.todayLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {filterChips.map((chip) => {
            const active = filter === chip.key;
            return (
              <button
                key={chip.key}
                type="button"
                onClick={() =>
                  setFilter((cur) => (cur === chip.key ? "all" : chip.key))
                }
                className={cn(
                  "inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border-2 px-3 py-1 text-xs font-bold transition-all cursor-pointer",
                  active
                    ? "border-[#111111] bg-[#F4D738] text-[#111111] shadow-[2px_2px_0_#111111]"
                    : "border-[var(--border-ink)] bg-[var(--surface-elevated)] text-[var(--text-primary)] hover:bg-[#FDFD96] hover:text-[#111111]"
                )}
              >
                <span
                  className={cn(
                    "h-2.5 w-2.5 rounded-full border border-[#111111]",
                    chip.dot
                  )}
                />
                {chip.label}
              </button>
            );
          })}
          <Link
            href="/tasks"
            title="Create Task"
            aria-label="Add new task"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border-2 border-[#111111] bg-[#F4D738] text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#FFDB58]"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
          </Link>
        </div>
      </div>

      {/* Queue Heading */}
      <div className="pt-1 border-t-2 border-[var(--border-subtle)]">
        <div className="flex items-center justify-between text-xs font-bold text-[var(--text-secondary)] pt-2">
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-[#9723C9]" />
            NYXIE Priority Queue
          </span>
          <Link href="/notifications" className="underline hover:opacity-75">
            Inbox
          </Link>
        </div>
        <h2 className="mt-1 text-xl font-extrabold tracking-tight">
          Urgent &amp; Today ({totalQueueCount})
        </h2>
      </div>

      {/* Stacked Neo-Brutalist Pastel Cards */}
      <div className="flex flex-1 flex-col gap-3">
        {/* Card 1: Salmon Urgent Task / Deadline Card */}
        {(filter === "all" || filter === "tasks") && (
          <PastelCard
            tone="salmon"
            href={primaryTask?.href ?? "/tasks"}
            actionLabel="Open Tasks"
          >
            {primaryTask ? (
              <>
                <p className="text-[11px] font-bold">
                  Time: {primaryTask.timeLabel}
                </p>
                <h3 className="mt-1 pr-10 text-base sm:text-lg font-extrabold leading-snug">
                  {primaryTask.title}
                </h3>
                <p className="mt-1 text-xs font-semibold opacity-85">
                  Category: {primaryTask.category}
                </p>
                <div className="mt-3 flex items-center gap-2.5">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#111111] bg-[#FFFDF7] px-2.5 py-1 text-[11px] font-extrabold text-[#111111]">
                    <span className="h-2 w-2 rounded-full border border-[#111111] bg-[#BAFCA2]" />
                    {primaryTask.statusLabel}
                  </span>
                  <StripedProgressBar
                    valuePct={primaryTask.progressPct}
                    className="flex-1"
                  />
                </div>
              </>
            ) : (
              <>
                <p className="text-[11px] font-bold">Tasks Queue</p>
                <h3 className="mt-1 pr-10 text-base sm:text-lg font-extrabold leading-snug">
                  No urgent tasks yet
                </h3>
                <p className="mt-1 text-xs font-semibold opacity-85">
                  Add a task with a deadline to track progress here.
                </p>
                <div className="mt-3">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#111111] bg-[#FFFDF7] px-3 py-1 text-[11px] font-extrabold text-[#111111]">
                    Add your first task
                  </span>
                </div>
              </>
            )}
          </PastelCard>
        )}

        {/* Card 2: Lavender Next Routine / Reminder Card */}
        {(filter === "all" || filter === "routine" || filter === "tasks") && (
          <PastelCard
            tone="lavender"
            href="/routines"
            actionLabel="Open Routines"
          >
            <p className="text-[11px] font-bold">
              Time: {data.nextRoutine?.timeLabel ?? "Daily Rhythm"} · Routine
            </p>
            <h3 className="mt-1 pr-10 text-base sm:text-lg font-extrabold leading-snug">
              {data.nextRoutine?.title ?? "Daily Routines"}
            </h3>
            <p className="mt-1 text-xs font-medium opacity-85 line-clamp-2">
              {data.nextRoutine?.description ??
                "Keep morning and evening habits anchored to your local timezone."}
            </p>
            <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border-2 border-[#111111] bg-[#FFFDF7] px-3 py-2 text-[#111111]">
              <div className="flex items-center gap-2 text-xs font-bold truncate">
                <Bell className="h-3.5 w-3.5 text-[#FF7A5C] shrink-0" />
                <span className="truncate">
                  {data.nextRoutine
                    ? `${data.nextRoutine.stepsDone}/${data.nextRoutine.stepsTotal} steps today`
                    : "Configure schedule"}
                </span>
              </div>
              <Link
                href="/routines"
                className="rounded-lg border-[1.5px] border-[#111111] bg-[#F4D738] px-3 py-1 text-[11px] font-extrabold text-[#111111] hover:bg-[#FFDB58] transition-colors shrink-0"
              >
                Open
              </Link>
            </div>
          </PastelCard>
        )}

        {/* Card 3: Cyan Finance & Ration KPI Card */}
        {(filter === "all" || filter === "finance") && (
          <PastelCard tone="cyan" href="/finance" actionLabel="Open Finance">
            <p className="text-[11px] font-bold">Budget &amp; Ration Pulse</p>
            <h3 className="mt-1 pr-10 text-base sm:text-lg font-extrabold leading-snug">
              Monthly Cashflow
            </h3>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <p className="text-[10px] font-bold uppercase opacity-75">
                  Remaining Budget
                </p>
                <p className="text-lg font-extrabold tabular-nums">
                  {data.financeSnapshot.remainingFormatted}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase opacity-75">
                  Lists
                </p>
                <p className="text-lg font-extrabold tabular-nums">
                  {data.financeSnapshot.activeListsCount}
                </p>
              </div>
            </div>
            <div className="mt-2.5 flex items-center justify-between text-[11px] font-bold">
              <span className="inline-flex items-center gap-1">
                <Wallet className="h-3.5 w-3.5" />
                Spent: {data.financeSnapshot.actualSpentFormatted}
              </span>
              <Link
                href="/ration"
                className="inline-flex items-center gap-0.5 underline"
              >
                Ration <ArrowUpRight className="h-3 w-3" />
              </Link>
            </div>
          </PastelCard>
        )}

        {/* Card 4: Mint Green Habits & Goals Card */}
        {(filter === "all" || filter === "habits") && (
          <PastelCard tone="mint" href="/habits" actionLabel="Open Habits">
            <p className="text-[11px] font-bold">Habits &amp; Goals</p>
            <h3 className="mt-1 pr-10 text-base sm:text-lg font-extrabold leading-snug">
              Daily Consistency
            </h3>
            <div className="mt-2.5 flex items-center justify-between text-xs font-extrabold tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <Flame className="h-4 w-4" />
                {data.habitsSnapshot.completedToday}/
                {data.habitsSnapshot.totalHabits} today ·{" "}
                {data.habitsSnapshot.topStreakDays}d streak
              </span>
            </div>
            {data.habitsSnapshot.focusGoalTitle ? (
              <div className="mt-2.5 space-y-1">
                <div className="flex justify-between text-[11px] font-bold">
                  <span className="truncate pr-2">
                    Goal: {data.habitsSnapshot.focusGoalTitle}
                  </span>
                </div>
                <StripedProgressBar valuePct={data.habitsSnapshot.focusGoalPct} />
              </div>
            ) : (
              <p className="mt-2 text-xs font-semibold opacity-85">
                Log daily habits and track personal goal milestones.
              </p>
            )}
          </PastelCard>
        )}

        {secondaryTask && filter === "tasks" ? (
          <PastelCard
            tone="yellow"
            href={secondaryTask.href}
            actionLabel="Open Task"
          >
            <p className="text-[11px] font-bold">
              Next up · {secondaryTask.timeLabel}
            </p>
            <h3 className="mt-1 pr-10 text-base font-extrabold">
              {secondaryTask.title}
            </h3>
          </PastelCard>
        ) : null}
      </div>
    </aside>
  );
}
