import { differenceInCalendarDays, parseISO } from "date-fns";
import type { HabitLogRow } from "./types";

/**
 * Pure client-safe calculation of current & longest completion streaks
 * from YYYY-MM-DD habit logs.
 */
export function computeHabitStreaks(
  logs: readonly HabitLogRow[],
  todayLocalDate: string
): {
  currentStreak: number;
  bestStreak: number;
  totalCompletions: number;
} {
  const completedDates = Array.from(
    new Set(logs.filter((l) => l.completed).map((l) => l.log_date_local))
  ).sort((a, b) => a.localeCompare(b));

  if (!completedDates.length) {
    return { currentStreak: 0, bestStreak: 0, totalCompletions: 0 };
  }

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
