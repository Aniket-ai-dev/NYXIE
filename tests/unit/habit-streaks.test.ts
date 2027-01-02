import { describe, expect, it } from "vitest";
import { computeHabitStreaks } from "@/modules/habits/streaks";
import type { HabitLogRow } from "@/modules/habits/types";

function log(date: string): HabitLogRow {
  return {
    id: date,
    user_id: "u1",
    habit_id: "h1",
    log_date_local: date,
    completed: true,
    numeric_value: 1,
    duration_minutes: 0,
    notes: "",
    idempotency_key: null,
    created_at: `${date}T08:00:00.000Z`,
    updated_at: `${date}T08:00:00.000Z`,
  };
}

describe("Phase 3 scheduled-day-aware habit streaks", () => {
  it("preserves a Mon/Wed/Fri streak across Tuesday, Thursday, and weekend", () => {
    // 2026-12-28 Mon, 2026-12-30 Wed, 2027-01-01 Fri; checked on 2027-01-02 Sat
    const res = computeHabitStreaks(
      [log("2026-12-28"), log("2026-12-30"), log("2027-01-01")],
      "2027-01-02",
      { rruleText: "FREQ=WEEKLY;BYDAY=MO,WE,FR" }
    );
    expect(res.currentStreak).toBe(3);
    expect(res.bestStreak).toBe(3);
    expect(res.totalCompletions).toBe(3);
  });

  it("breaks a Mon/Wed/Fri streak when a scheduled Wednesday is missed", () => {
    const res = computeHabitStreaks(
      [log("2026-12-28"), log("2027-01-01")],
      "2027-01-02",
      { rruleText: "FREQ=WEEKLY;BYDAY=MO,WE,FR" }
    );
    expect(res.currentStreak).toBe(1);
    expect(res.bestStreak).toBe(1);
  });
});
