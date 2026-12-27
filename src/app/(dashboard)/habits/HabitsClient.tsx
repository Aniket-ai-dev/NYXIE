"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Badge,
  Button,
  EditorialCard,
  EmptyState,
  Input,
  Label,
  Select,
  StatusBanner,
} from "@/components/ui/primitives";
import { computeHabitStreaks } from "@/modules/habits/streaks";
import type {
  HabitLogRow,
  HabitRow,
  HabitTrackingType,
} from "@/modules/habits/types";

export function HabitsClient({
  timezone,
  todayLocalDate,
  habits,
  logsByHabit,
}: {
  timezone: string;
  todayLocalDate: string;
  habits: HabitRow[];
  logsByHabit: Record<string, HabitLogRow[]>;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [trackingType, setTrackingType] =
    useState<HabitTrackingType>("boolean");
  const [targetValue, setTargetValue] = useState("1");
  const [unitLabel, setUnitLabel] = useState("check");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [numericDrafts, setNumericDrafts] = useState<Record<string, string>>(
    {}
  );

  async function handleCreateHabit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/habits", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          title,
          description: "",
          tracking_type: trackingType,
          target_value: Number(targetValue) || 1,
          unit_label:
            trackingType === "duration"
              ? "minutes"
              : trackingType === "boolean"
                ? "check"
                : unitLabel || "units",
          rrule_text: "FREQ=DAILY;INTERVAL=1",
          timezone,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Failed to create habit.");
      setTitle("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save habit.");
    } finally {
      setSaving(false);
    }
  }

  async function logBoolean(habit: HabitRow, completed: boolean) {
    await fetch(`/api/habits/${habit.id}/logs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        log_date_local: todayLocalDate,
        completed,
        numeric_value: completed ? 1 : 0,
        duration_minutes: 0,
        notes: "",
      }),
    });
    router.refresh();
  }

  async function logValue(habit: HabitRow) {
    const val = Number(numericDrafts[habit.id] ?? habit.target_value) || 0;
    await fetch(`/api/habits/${habit.id}/logs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        log_date_local: todayLocalDate,
        completed: val >= habit.target_value,
        numeric_value: habit.tracking_type === "numeric" ? val : 0,
        duration_minutes:
          habit.tracking_type === "duration" ? Math.round(val) : 0,
        notes: "",
      }),
    });
    router.refresh();
  }

  async function removeHabit(id: string) {
    await fetch(`/api/habits/${id}`, { method: "DELETE" });
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <EditorialCard>
        <h2 className="text-lg font-semibold">Create Habit</h2>
        <form onSubmit={handleCreateHabit} className="mt-4 space-y-4">
          {error ? <StatusBanner tone="error" message={error} /> : null}
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <Label htmlFor="habit-title">Habit Title</Label>
              <Input
                id="habit-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Evening Walk / Read 20 Pages"
                required
              />
            </div>
            <div>
              <Label htmlFor="habit-type">Tracking Type</Label>
              <Select
                id="habit-type"
                value={trackingType}
                onChange={(e) => {
                  const next = e.target.value as HabitTrackingType;
                  setTrackingType(next);
                  if (next === "boolean") {
                    setTargetValue("1");
                    setUnitLabel("check");
                  } else if (next === "duration") {
                    setTargetValue("30");
                    setUnitLabel("minutes");
                  } else {
                    setTargetValue("8");
                    setUnitLabel("glasses");
                  }
                }}
              >
                <option value="boolean">Yes / No</option>
                <option value="numeric">Numeric Target</option>
                <option value="duration">Duration (Minutes)</option>
              </Select>
            </div>
            {trackingType !== "boolean" ? (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label htmlFor="habit-target">Target</Label>
                  <Input
                    id="habit-target"
                    type="number"
                    min={1}
                    value={targetValue}
                    onChange={(e) => setTargetValue(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="habit-unit">Unit</Label>
                  <Input
                    id="habit-unit"
                    value={unitLabel}
                    onChange={(e) => setUnitLabel(e.target.value)}
                  />
                </div>
              </div>
            ) : null}
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Create Habit"}
            </Button>
          </div>
        </form>
      </EditorialCard>

      {habits.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {habits.map((habit) => {
            const logs = logsByHabit[habit.id] ?? [];
            const todayLog = logs.find(
              (l) => l.log_date_local === todayLocalDate
            );
            const streaks = computeHabitStreaks(logs, todayLocalDate);

            return (
              <EditorialCard key={habit.id} className="space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-semibold">{habit.title}</h3>
                    <p className="text-xs text-[var(--text-muted)]">
                      {habit.tracking_type} · Target {habit.target_value}{" "}
                      {habit.unit_label}
                    </p>
                  </div>
                  <Badge tone={todayLog?.completed ? "mint" : "gold"}>
                    {todayLog?.completed ? "Done Today" : "Pending"}
                  </Badge>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-2xl bg-[var(--bg-cream)]/70 p-3 text-xs">
                  <div>
                    <span className="text-[var(--text-muted)]">Current</span>
                    <p className="font-semibold tabular-nums">
                      {streaks.currentStreak}d
                    </p>
                  </div>
                  <div>
                    <span className="text-[var(--text-muted)]">Best</span>
                    <p className="font-semibold tabular-nums">
                      {streaks.bestStreak}d
                    </p>
                  </div>
                  <div>
                    <span className="text-[var(--text-muted)]">Total</span>
                    <p className="font-semibold tabular-nums">
                      {streaks.totalCompletions}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  {habit.tracking_type === "boolean" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant={todayLog?.completed ? "secondary" : "primary"}
                      onClick={() => logBoolean(habit, !todayLog?.completed)}
                    >
                      {todayLog?.completed
                        ? "Undo Today"
                        : "Complete Today"}
                    </Button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        aria-label={`Log ${habit.title}`}
                        type="number"
                        min={0}
                        className="w-24"
                        value={
                          numericDrafts[habit.id] ??
                          String(
                            habit.tracking_type === "duration"
                              ? (todayLog?.duration_minutes ?? habit.target_value)
                              : (todayLog?.numeric_value ?? habit.target_value)
                          )
                        }
                        onChange={(e) =>
                          setNumericDrafts((prev) => ({
                            ...prev,
                            [habit.id]: e.target.value,
                          }))
                        }
                      />
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => logValue(habit)}
                      >
                        Log {habit.unit_label}
                      </Button>
                    </div>
                  )}

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => removeHabit(habit.id)}
                  >
                    Delete
                  </Button>
                </div>
              </EditorialCard>
            );
          })}
        </div>
      ) : (
        <EmptyState
          title="No habits tracked yet"
          description="Create boolean, numeric, or duration habits to build daily consistency."
        />
      )}
    </div>
  );
}
