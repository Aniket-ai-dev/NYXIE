import { differenceInCalendarDays, parseISO } from "date-fns";
import type { HabitLogRow } from "./types";

const RRULE_DOW_MAP: Record<string, number> = {
  SU: 0,
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
};

function parseScheduledWeekdays(rruleText?: string | null): Set<number> | null {
  if (!rruleText) return null;
  const upper = rruleText.trim().toUpperCase().replace(/^RRULE:/, "");
  const match = /BYDAY=([A-Z,]+)/.exec(upper);
  if (!match) return null;
  const set = new Set<number>();
  for (const token of match[1]!.split(",")) {
    const code = token.trim().slice(-2);
    const num = RRULE_DOW_MAP[code];
    if (num !== undefined) set.add(num);
  }
  return set.size > 0 ? set : null;
}

function addDays(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

function utcDayOfWeek(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/**
 * Pure client-safe calculation of current & longest completion streaks
 * from YYYY-MM-DD habit logs. When `options.rruleText` includes `BYDAY=...`,
 * non-scheduled weekdays are skipped so a Mon/Wed/Fri habit never loses its
 * streak on Tuesday.
 */
export function computeHabitStreaks(
  logs: readonly HabitLogRow[],
  todayLocalDate: string,
  options?: { rruleText?: string | null }
): {
  currentStreak: number;
  bestStreak: number;
  totalCompletions: number;
} {
  const completedSet = new Set(
    logs.filter((l) => l.completed).map((l) => l.log_date_local)
  );
  const completedDates = Array.from(completedSet).sort((a, b) =>
    a.localeCompare(b)
  );

  if (!completedDates.length) {
    return { currentStreak: 0, bestStreak: 0, totalCompletions: 0 };
  }

  const scheduledWeekdays = parseScheduledWeekdays(options?.rruleText);

  if (!scheduledWeekdays) {
    let bestStreak = 1;
    let run = 1;
    for (let i = 1; i < completedDates.length; i++) {
      const diff = differenceInCalendarDays(
        parseISO(completedDates[i]!),
        parseISO(completedDates[i - 1]!)
      );
      if (diff === 1) {
        run++;
        bestStreak = Math.max(bestStreak, run);
      } else {
        run = 1;
      }
    }

    const latest = completedDates[completedDates.length - 1]!;
    const daysSinceLatest = differenceInCalendarDays(
      parseISO(todayLocalDate),
      parseISO(latest)
    );

    let currentStreak = 0;
    if (daysSinceLatest <= 1 && daysSinceLatest >= 0) {
      currentStreak = 1;
      for (let i = completedDates.length - 1; i > 0; i--) {
        const diff = differenceInCalendarDays(
          parseISO(completedDates[i]!),
          parseISO(completedDates[i - 1]!)
        );
        if (diff === 1) {
          currentStreak++;
        } else {
          break;
        }
      }
    }

    return {
      currentStreak,
      bestStreak,
      totalCompletions: completedDates.length,
    };
  }

  // Scheduled-day-aware calculation walking calendar days from earliest to today.
  const firstDate = completedDates[0]!;
  let bestStreak = 0;
  let running = 0;
  let cursor = firstDate;
  const maxSpan = Math.min(
    3660,
    Math.max(0, differenceInCalendarDays(parseISO(todayLocalDate), parseISO(firstDate)))
  );

  for (let i = 0; i <= maxSpan; i++) {
    const isScheduled = scheduledWeekdays.has(utcDayOfWeek(cursor));
    const isDone = completedSet.has(cursor);
    if (isDone) {
      running++;
      bestStreak = Math.max(bestStreak, running);
    } else if (isScheduled && cursor < todayLocalDate) {
      running = 0;
    }
    cursor = addDays(cursor, 1);
  }

  // Current streak walks backwards from today, skipping unscheduled days and allowing today to be pending.
  let currentStreak = 0;
  let back = todayLocalDate;
  for (let i = 0; i < 3660 && back >= firstDate; i++) {
    const isScheduled = scheduledWeekdays.has(utcDayOfWeek(back));
    const isDone = completedSet.has(back);
    if (isDone) {
      currentStreak++;
    } else if (isScheduled && back < todayLocalDate) {
      break;
    }
    back = addDays(back, -1);
  }

  return {
    currentStreak,
    bestStreak: Math.max(bestStreak, currentStreak),
    totalCompletions: completedDates.length,
  };
}
