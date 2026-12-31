"use client";

import { useMemo } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

const WEEKDAY_LABELS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const;

function addDaysUtc(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

function getStartOfSundayWeek(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = dt.getUTCDay();
  return addDaysUtc(dateStr, -dow);
}

export function WeekStripCalendar({
  todayLocal,
  selectedDay,
  onSelectDay,
  eventDates = [],
}: {
  todayLocal: string;
  selectedDay: string;
  onSelectDay: (dateStr: string) => void;
  eventDates?: string[];
}) {
  const eventSet = useMemo(() => new Set(eventDates), [eventDates]);

  const weekDates = useMemo(() => {
    const sunday = getStartOfSundayWeek(selectedDay);
    return Array.from({ length: 7 }, (_, i) => addDaysUtc(sunday, i));
  }, [selectedDay]);

  return (
    <div
      aria-label="Week calendar strip"
      className="flex flex-col gap-1.5 rounded-[18px] border-2 border-[var(--border-ink)] bg-[var(--surface-card)] px-1.5 py-2 shadow-[3px_3px_0_var(--shadow-ink)] sm:flex-row sm:items-center sm:justify-between sm:gap-1 sm:px-3 sm:py-2.5"
    >
      <div className="flex items-center justify-between sm:hidden">
        <button
          type="button"
          aria-label="Previous week"
          onClick={() => onSelectDay(addDaysUtc(selectedDay, -7))}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--text-primary)] hover:bg-[var(--bg-cream)] cursor-pointer"
        >
          <ChevronLeft className="h-4 w-4 stroke-[2.5]" />
        </button>
        <span className="text-xs font-extrabold uppercase tracking-wide text-[var(--text-muted)]">
          Week of {weekDates[0]}
        </span>
        <button
          type="button"
          aria-label="Next week"
          onClick={() => onSelectDay(addDaysUtc(selectedDay, 7))}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--text-primary)] hover:bg-[var(--bg-cream)] cursor-pointer"
        >
          <ChevronRight className="h-4 w-4 stroke-[2.5]" />
        </button>
      </div>

      <button
        type="button"
        aria-label="Previous week"
        onClick={() => onSelectDay(addDaysUtc(selectedDay, -7))}
        className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--text-primary)] hover:bg-[var(--bg-cream)] cursor-pointer sm:inline-flex"
      >
        <ChevronLeft className="h-4 w-4 stroke-[2.5]" />
      </button>

      <div className="grid w-full flex-1 grid-cols-7 gap-0.5 text-center sm:gap-1.5">
        {weekDates.map((dateStr, idx) => {
          const isSelected = dateStr === selectedDay;
          const isToday = dateStr === todayLocal;
          const hasItems = eventSet.has(dateStr);
          const dayNum = Number(dateStr.slice(8));
          const label = WEEKDAY_LABELS[idx] ?? "DAY";

          return (
            <button
              key={dateStr}
              type="button"
              onClick={() => onSelectDay(dateStr)}
              aria-pressed={isSelected}
              aria-label={`Select ${dateStr}`}
              className="flex min-h-[54px] min-w-[44px] w-full flex-col items-center justify-center gap-1 rounded-xl py-1 transition-colors hover:bg-[var(--bg-cream)]/80 cursor-pointer"
            >
              <span
                className={cn(
                  "text-[10px] font-extrabold tracking-wide",
                  isSelected
                    ? "text-[var(--text-primary)]"
                    : isToday
                      ? "text-[#FF6B6B]"
                      : "text-[var(--text-muted)]"
                )}
              >
                {label}
              </span>
              <span
                className={cn(
                  "flex h-8 w-8 items-center justify-center rounded-full text-xs font-extrabold tabular-nums transition-all",
                  isSelected
                    ? "border-2 border-[#111111] bg-[#FF6B6B] text-white shadow-[1px_2px_0_#111111]"
                    : isToday
                      ? "border-2 border-[#111111] bg-[#FDFD96] text-[#111111]"
                      : "text-[var(--text-primary)]"
                )}
              >
                {dayNum}
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  hasItems ? "bg-[var(--text-primary)]" : "bg-transparent"
                )}
              />
            </button>
          );
        })}
      </div>

      <button
        type="button"
        aria-label="Next week"
        onClick={() => onSelectDay(addDaysUtc(selectedDay, 7))}
        className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--text-primary)] hover:bg-[var(--bg-cream)] cursor-pointer sm:inline-flex"
      >
        <ChevronRight className="h-4 w-4 stroke-[2.5]" />
      </button>
    </div>
  );
}
