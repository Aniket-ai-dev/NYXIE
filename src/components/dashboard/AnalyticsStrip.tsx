"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Flame, Layers } from "lucide-react";
import { EditorialCard } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import type { AnalyticsSummaryData } from "./types";

export function AnalyticsStrip({ data }: { data: AnalyticsSummaryData }) {
  const [selectedWeekIdx, setSelectedWeekIdx] = useState(
    Math.max(0, data.weeklyActivity.length - 1)
  );

  // 28 discrete radial gauge ticks spanning 180° semi-circle
  const totalTicks = 28;
  const activeTicks = Math.round((data.completionRatePct / 100) * totalTicks);
  const remainingPct = Math.max(0, 100 - data.completionRatePct);
  const resultLabel =
    data.completionRatePct >= 70
      ? "Great Result"
      : data.completionRatePct >= 40
        ? "Steady Pace"
        : "Getting Started";

  const maxWeekCount = Math.max(
    1,
    ...data.weeklyActivity.map((w) => w.count)
  );
  const activeWeek =
    data.weeklyActivity[selectedWeekIdx] ?? data.weeklyActivity[0];

  const [b0, b1, b2] = [
    data.domainBreakdown[0] ?? { key: "tasks", label: "Tasks", count: 0, pct: 0 },
    data.domainBreakdown[1] ?? { key: "finance", label: "Finance", count: 0, pct: 0 },
    data.domainBreakdown[2] ?? { key: "habits", label: "Habits", count: 0, pct: 0 },
  ];

  return (
    <section className="grid gap-3.5 md:grid-cols-3">
      {/* 1. Segmented Semi-Circular Arc Gauge (Task & Habit Statistics) */}
      <EditorialCard className="flex flex-col justify-between p-5 bg-[var(--surface-card)]">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-extrabold">Task Statistics</h3>
          <Link
            href="/tasks"
            className="text-xs font-bold underline hover:opacity-75"
          >
            All Time ›
          </Link>
        </div>

        <div className="relative mx-auto mt-3 flex w-full max-w-[230px] flex-col items-center">
          <svg
            viewBox="0 0 220 124"
            className="w-full overflow-visible"
            role="img"
            aria-label={`Completion rate ${data.completionRatePct}%`}
          >
            {Array.from({ length: totalTicks }).map((_, idx) => {
              const angleDeg = 180 + (idx / (totalTicks - 1)) * 180;
              const rad = (angleDeg * Math.PI) / 180;
              const rInner = 74;
              const rOuter = 94;
              const x1 = (110 + rInner * Math.cos(rad)).toFixed(2);
              const y1 = (108 + rInner * Math.sin(rad)).toFixed(2);
              const x2 = (110 + rOuter * Math.cos(rad)).toFixed(2);
              const y2 = (108 + rOuter * Math.sin(rad)).toFixed(2);
              const filled = idx < activeTicks;
              return (
                <line
                  key={idx}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={filled ? "#7FBC8C" : "#E3DFF2"}
                  strokeWidth="5"
                  strokeLinecap="round"
                />
              );
            })}
          </svg>
          <div className="-mt-11 flex flex-col items-center text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#111111] bg-[#BAFCA2] px-3 py-1 text-[11px] font-extrabold text-[#111111] shadow-[2px_2px_0_#111111]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {resultLabel}
            </span>
            <Link
              href="/habits"
              className="mt-2 text-[11px] font-bold text-[var(--text-secondary)] hover:underline"
            >
              All Stats ↗
            </Link>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 pt-2 border-t-2 border-[var(--border-subtle)]">
          <div>
            <p className="text-3xl font-extrabold tracking-tight tabular-nums">
              {data.completionRatePct}
              <span className="text-base font-bold text-[var(--text-muted)]">%</span>
            </p>
            <p className="mt-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
              Completed ({data.completedCount})
            </p>
          </div>
          <div>
            <p className="text-3xl font-extrabold tracking-tight tabular-nums">
              {remainingPct}
              <span className="text-base font-bold text-[var(--text-muted)]">%</span>
            </p>
            <p className="mt-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
              Remaining ({data.pendingCount})
            </p>
          </div>
        </div>
      </EditorialCard>

      {/* 2. Overlapping Neo-Brutalist Bubbles (Life OS Mix) */}
      <EditorialCard className="flex flex-col justify-between p-5 bg-[var(--surface-card)]">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-extrabold">NYXIE Mix</h3>
          <Link
            href="/goals"
            className="text-xs font-bold underline hover:opacity-75"
          >
            All Time ›
          </Link>
        </div>

        <div className="relative mx-auto my-2 flex h-36 w-full max-w-[230px] items-center justify-center">
          {/* Primary Dominant Bubble */}
          <div className="flex h-24 w-24 items-center justify-center rounded-full border-2 border-[#111111] bg-[#F4D738] text-xl font-extrabold text-[#111111] shadow-[3px_3px_0_#111111] tabular-nums">
            {b0.pct}%
          </div>

          {/* Secondary Overlapping Bubble */}
          <div className="absolute right-2 top-2 flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#111111] bg-[#87CEEB] text-sm font-extrabold text-[#111111] shadow-[2px_2px_0_#111111] tabular-nums">
            {b1.pct}%
          </div>

          {/* Tertiary Overlapping Bubble */}
          <div className="absolute bottom-2 left-3 flex h-12 w-12 items-center justify-center rounded-full border-2 border-[#111111] bg-[#FFB2EF] text-xs font-extrabold text-[#111111] shadow-[2px_2px_0_#111111] tabular-nums">
            {b2.pct}%
          </div>

          <Link
            href="/finance"
            className="absolute left-0 top-2 inline-flex items-center gap-1 rounded-full border-2 border-[#111111] bg-[#C4A1FF] px-2.5 py-1 text-[10px] font-extrabold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#A388EE]"
          >
            Explore <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        <div className="grid grid-cols-3 gap-2 pt-2 border-t-2 border-[var(--border-subtle)]">
          {[b0, b1, b2].map((item) => (
            <div key={item.key} className="min-w-0">
              <p className="text-xl font-extrabold tabular-nums">
                {item.count}
              </p>
              <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] font-semibold text-[var(--text-secondary)]">
                <Layers className="h-3 w-3 shrink-0" />
                <span className="truncate">{item.label}</span>
              </p>
            </div>
          ))}
        </div>
      </EditorialCard>

      {/* 3. Striped Weekly Activity Bar Chart */}
      <EditorialCard className="flex flex-col justify-between p-5 bg-[var(--surface-card)]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-extrabold">Your Activity</h3>
            <p className="mt-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
              Active items: {activeWeek?.count ?? 0} ({activeWeek?.rangeLabel})
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border-2 border-[#111111] bg-[#FFA07A] px-2.5 py-0.5 text-[10px] font-extrabold text-[#111111]">
            <Flame className="h-3 w-3" />
            4W
          </span>
        </div>

        <div className="relative mt-5 flex h-36 items-end justify-between gap-3 px-2 pt-8">
          {data.weeklyActivity.map((wk, idx) => {
            const heightPct = Math.max(
              22,
              Math.round((wk.count / maxWeekCount) * 100)
            );
            const active = idx === selectedWeekIdx;
            return (
              <div
                key={wk.weekLabel}
                className="relative flex flex-1 flex-col items-center justify-end h-full"
              >
                {active ? (
                  <div className="absolute -top-2 z-10 whitespace-nowrap rounded-xl border-2 border-[#111111] bg-[#FDFD96] px-2.5 py-1 text-[10px] font-extrabold text-[#111111] shadow-[2px_2px_0_#111111]">
                    {wk.deltaLabel}
                  </div>
                ) : null}

                <button
                  type="button"
                  onClick={() => setSelectedWeekIdx(idx)}
                  aria-label={`Select ${wk.weekLabel} (${wk.count} items)`}
                  style={{ height: `${heightPct}%` }}
                  className={cn(
                    "relative w-full max-w-[36px] overflow-hidden rounded-t-xl rounded-b-md border-2 border-[#111111] transition-all cursor-pointer",
                    active
                      ? "bg-[#FF7A5C] shadow-[2px_2px_0_#111111]"
                      : "bg-[#E3DFF2] hover:bg-[#C4A1FF]"
                  )}
                >
                  {active ? (
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 opacity-35"
                      style={{
                        backgroundImage:
                          "repeating-linear-gradient(-45deg, #111111 0px, #111111 2px, transparent 2px, transparent 6px)",
                      }}
                    />
                  ) : null}
                </button>
              </div>
            );
          })}
        </div>

        <div className="mt-3 grid grid-cols-4 gap-2 text-center text-[11px] font-extrabold">
          {data.weeklyActivity.map((wk, idx) => (
            <button
              key={wk.weekLabel}
              type="button"
              onClick={() => setSelectedWeekIdx(idx)}
              className={cn(
                "truncate rounded-lg py-1 cursor-pointer transition-colors",
                idx === selectedWeekIdx
                  ? "border border-[#111111] bg-[#F4D738] text-[#111111]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              )}
            >
              {wk.weekLabel}
            </button>
          ))}
        </div>
      </EditorialCard>
    </section>
  );
}
