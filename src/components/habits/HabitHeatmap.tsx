"use client";

import type { HabitLogRow } from "@/modules/habits/types";

function addDays(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

/**
 * Accessible 12-week (84-day) habit completion heatmap backed strictly by
 * persisted `habit_logs` records (zero fabricated entries).
 */
export function HabitHeatmap({
  habitTitle,
  logs,
  todayLocalDate,
}: {
  habitTitle: string;
  logs: readonly HabitLogRow[];
  todayLocalDate: string;
}) {
  const completedDates = new Set(
    logs.filter((l) => l.completed).map((l) => l.log_date_local)
  );
  const days: Array<{ date: string; done: boolean }> = [];
  for (let offset = 83; offset >= 0; offset--) {
    const date = addDays(todayLocalDate, -offset);
    days.push({ date, done: completedDates.has(date) });
  }
  const doneCount = days.filter((d) => d.done).length;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--text-muted)]">
        <span>Last 12 weeks</span>
        <span className="tabular-nums">{doneCount} / 84 days completed</span>
      </div>
      <div
        role="img"
        aria-label={`${habitTitle} 12-week heatmap: ${doneCount} of 84 days completed`}
        className="grid grid-flow-col grid-rows-7 gap-1 overflow-x-auto pb-1"
      >
        {days.map((d) => (
          <span
            key={d.date}
            title={`${d.date}: ${d.done ? "Completed" : "Not logged"}`}
            className={`h-3 w-3 rounded-[3px] border border-[var(--border-ink)] ${
              d.done ? "bg-[#7FBC8C]" : "bg-[var(--surface-elevated)]"
            }`}
          />
        ))}
      </div>
    </div>
  );
}
