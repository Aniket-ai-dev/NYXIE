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
import { RRULE_PRESETS } from "@/modules/routine/rrule";
import type { RoutineItemRow, RoutineRow } from "@/modules/routine/types";

export function RoutinesClient({
  timezone,
  todayLocalDate,
  routines,
  itemsByRoutine,
}: {
  timezone: string;
  todayLocalDate: string;
  routines: RoutineRow[];
  itemsByRoutine: Record<string, RoutineItemRow[]>;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [startTime, setStartTime] = useState("07:00");
  const [rruleText, setRruleText] = useState<string>(RRULE_PRESETS[0].value);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stepTitleMap, setStepTitleMap] = useState<Record<string, string>>({});

  async function handleCreateRoutine(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/routines", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          title,
          description: "",
          is_template: false,
          is_paused: false,
          rrule_text: rruleText,
          timezone,
          start_time_local: startTime,
          sort_order: routines.length,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Failed to create routine.");
      setTitle("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save routine.");
    } finally {
      setSaving(false);
    }
  }

  async function handleAddStep(routineId: string) {
    const stepTitle = (stepTitleMap[routineId] ?? "").trim();
    if (!stepTitle) return;
    await fetch(`/api/routines/${routineId}/items`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": crypto.randomUUID(),
      },
      body: JSON.stringify({
        title: stepTitle,
        duration_minutes: 15,
        time_offset_minutes: 0,
        sort_order: (itemsByRoutine[routineId] ?? []).length,
        notes: "",
      }),
    });
    setStepTitleMap((prev) => ({ ...prev, [routineId]: "" }));
    router.refresh();
  }

  async function toggleStepToday(routineId: string, item: RoutineItemRow) {
    const completedToday = item.last_completed_date_local === todayLocalDate;
    await fetch(`/api/routines/${routineId}/items`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        itemId: item.id,
        last_completed_date_local: completedToday ? null : todayLocalDate,
      }),
    });
    router.refresh();
  }

  async function togglePause(routine: RoutineRow) {
    await fetch(`/api/routines/${routine.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_paused: !routine.is_paused }),
    });
    router.refresh();
  }

  async function moveOrder(index: number, delta: -1 | 1) {
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= routines.length) return;
    const a = routines[index]!;
    const b = routines[targetIndex]!;
    await Promise.all([
      fetch(`/api/routines/${a.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sort_order: targetIndex }),
      }),
      fetch(`/api/routines/${b.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sort_order: index }),
      }),
    ]);
    router.refresh();
  }

  async function handleDelete(id: string) {
    await fetch(`/api/routines/${id}`, { method: "DELETE" });
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <EditorialCard>
        <h2 className="text-lg font-semibold">Create Daily / Recurring Routine</h2>
        <form onSubmit={handleCreateRoutine} className="mt-4 space-y-4">
          {error ? <StatusBanner tone="error" message={error} /> : null}
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <Label htmlFor="routine-title">Routine Name</Label>
              <Input
                id="routine-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Morning Clarity Routine"
                required
              />
            </div>
            <div>
              <Label htmlFor="routine-time">Local Start ({timezone})</Label>
              <Input
                id="routine-time"
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="routine-rrule">Recurrence (RFC 5545)</Label>
              <Select
                id="routine-rrule"
                value={rruleText}
                onChange={(e) => setRruleText(e.target.value)}
              >
                {RRULE_PRESETS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Create Routine"}
            </Button>
          </div>
        </form>
      </EditorialCard>

      {routines.length ? (
        <div className="space-y-4">
          {routines.map((routine, idx) => {
            const steps = itemsByRoutine[routine.id] ?? [];
            return (
              <EditorialCard key={routine.id} className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-semibold">{routine.title}</h3>
                      <Badge tone={routine.is_paused ? "neutral" : "olive"}>
                        {routine.is_paused ? "Paused" : "Active"}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      {routine.start_time_local} ({routine.timezone}) ·{" "}
                      {routine.rrule_text}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={idx === 0}
                      onClick={() => moveOrder(idx, -1)}
                    >
                      Up
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={idx === routines.length - 1}
                      onClick={() => moveOrder(idx, 1)}
                    >
                      Down
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => togglePause(routine)}
                    >
                      {routine.is_paused ? "Resume" : "Pause"}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDelete(routine.id)}
                    >
                      Delete
                    </Button>
                  </div>
                </div>

                {steps.length ? (
                  <ul className="space-y-2">
                    {steps.map((step) => {
                      const doneToday =
                        step.last_completed_date_local === todayLocalDate;
                      return (
                        <li
                          key={step.id}
                          className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-cream)]/65 px-4 py-2.5 text-sm"
                        >
                          <label className="flex items-center gap-3 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={doneToday}
                              onChange={() => toggleStepToday(routine.id, step)}
                              className="h-4 w-4 accent-[#111111]"
                            />
                            <span
                              className={
                                doneToday
                                  ? "line-through text-[var(--text-muted)]"
                                  : ""
                              }
                            >
                              {step.title}
                            </span>
                          </label>
                          <span className="text-xs text-[var(--text-muted)] tabular-nums">
                            {step.duration_minutes}m
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}

                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    aria-label={`Add step to ${routine.title}`}
                    placeholder="Add routine step (e.g. 10m stretching)..."
                    value={stepTitleMap[routine.id] ?? ""}
                    onChange={(e) =>
                      setStepTitleMap((prev) => ({
                        ...prev,
                        [routine.id]: e.target.value,
                      }))
                    }
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    className="w-full sm:w-auto"
                    onClick={() => handleAddStep(routine.id)}
                  >
                    Add Step
                  </Button>
                </div>
              </EditorialCard>
            );
          })}
        </div>
      ) : (
        <EmptyState
          title="No routines configured yet"
          description="Create a morning, evening, or work-block routine with timezone-anchored recurrence."
        />
      )}
    </div>
  );
}
