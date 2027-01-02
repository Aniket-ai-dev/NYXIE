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
import { formatRecurrenceLabel } from "@/lib/format/labels";
import { apiMutate } from "@/lib/client/api";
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
  const [editingRoutineId, setEditingRoutineId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editStartTime, setEditStartTime] = useState("07:00");
  const [editRrule, setEditRrule] = useState<string>(RRULE_PRESETS[0].value);
  const [editSaving, setEditSaving] = useState(false);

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

  function beginEditRoutine(routine: RoutineRow) {
    setError(null);
    setEditingRoutineId(routine.id);
    setEditTitle(routine.title);
    setEditStartTime(routine.start_time_local);
    setEditRrule(routine.rrule_text);
  }

  async function handleSaveRoutineEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingRoutineId || !editTitle.trim() || editSaving) return;
    setEditSaving(true);
    setError(null);
    try {
      const res = await apiMutate(`/api/routines/${editingRoutineId}`, {
        method: "PATCH",
        body: {
          title: editTitle.trim(),
          start_time_local: editStartTime,
          rrule_text: editRrule,
        },
      });
      if (!res.ok) {
        setError(res.error ?? "Could not update routine.");
        return;
      }
      setEditingRoutineId(null);
      router.refresh();
    } finally {
      setEditSaving(false);
    }
  }

  async function handleAddStep(routineId: string) {
    const stepTitle = (stepTitleMap[routineId] ?? "").trim();
    if (!stepTitle) return;
    setError(null);
    const res = await apiMutate(`/api/routines/${routineId}/items`, {
      method: "POST",
      headers: { "Idempotency-Key": crypto.randomUUID() },
      body: {
        title: stepTitle,
        duration_minutes: 15,
        time_offset_minutes: 0,
        sort_order: (itemsByRoutine[routineId] ?? []).length,
        notes: "",
      },
    });
    if (!res.ok) {
      setError(res.error ?? "Could not add routine step.");
      return;
    }
    setStepTitleMap((prev) => ({ ...prev, [routineId]: "" }));
    router.refresh();
  }

  async function handleDeleteStep(routineId: string, itemId: string) {
    setError(null);
    const res = await apiMutate(`/api/routines/${routineId}/items`, {
      method: "DELETE",
      body: { itemId },
    });
    if (!res.ok) {
      setError(res.error ?? "Could not delete routine step.");
      return;
    }
    router.refresh();
  }

  async function toggleStepToday(routineId: string, item: RoutineItemRow) {
    setError(null);
    const completedToday = item.last_completed_date_local === todayLocalDate;
    const res = await apiMutate(`/api/routines/${routineId}/items`, {
      method: "PATCH",
      body: {
        itemId: item.id,
        last_completed_date_local: completedToday ? null : todayLocalDate,
      },
    });
    if (!res.ok) {
      setError(res.error ?? "Could not update routine step.");
      return;
    }
    router.refresh();
  }

  async function togglePause(routine: RoutineRow) {
    setError(null);
    const res = await apiMutate(`/api/routines/${routine.id}`, {
      method: "PATCH",
      body: { is_paused: !routine.is_paused },
    });
    if (!res.ok) {
      setError(res.error ?? "Could not toggle routine state.");
      return;
    }
    router.refresh();
  }

  async function moveOrder(index: number, delta: -1 | 1) {
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= routines.length) return;
    setError(null);
    const a = routines[index]!;
    const b = routines[targetIndex]!;
    const [r1, r2] = await Promise.all([
      apiMutate(`/api/routines/${a.id}`, {
        method: "PATCH",
        body: { sort_order: targetIndex },
      }),
      apiMutate(`/api/routines/${b.id}`, {
        method: "PATCH",
        body: { sort_order: index },
      }),
    ]);
    if (!r1.ok || !r2.ok) {
      setError(r1.error ?? r2.error ?? "Could not reorder routines.");
      return;
    }
    router.refresh();
  }

  async function handleDelete(id: string) {
    setError(null);
    const res = await apiMutate(`/api/routines/${id}`, { method: "DELETE" });
    if (!res.ok) {
      setError(res.error ?? "Could not delete routine.");
      return;
    }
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
            const isEditing = editingRoutineId === routine.id;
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
                      {formatRecurrenceLabel(routine.rrule_text)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        isEditing
                          ? setEditingRoutineId(null)
                          : beginEditRoutine(routine)
                      }
                    >
                      {isEditing ? "Cancel" : "Edit"}
                    </Button>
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

                {isEditing ? (
                  <form
                    onSubmit={handleSaveRoutineEdit}
                    className="rounded-2xl border-2 border-[var(--border-ink)] bg-[var(--bg-cream)] p-3.5 space-y-3"
                  >
                    <div className="grid gap-3 sm:grid-cols-4">
                      <div className="sm:col-span-2">
                        <Label htmlFor={`edit-rt-title-${routine.id}`}>
                          Routine Name
                        </Label>
                        <Input
                          id={`edit-rt-title-${routine.id}`}
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          required
                        />
                      </div>
                      <div>
                        <Label htmlFor={`edit-rt-time-${routine.id}`}>
                          Start Time
                        </Label>
                        <Input
                          id={`edit-rt-time-${routine.id}`}
                          type="time"
                          value={editStartTime}
                          onChange={(e) => setEditStartTime(e.target.value)}
                          required
                        />
                      </div>
                      <div>
                        <Label htmlFor={`edit-rt-rrule-${routine.id}`}>
                          Recurrence
                        </Label>
                        <Select
                          id={`edit-rt-rrule-${routine.id}`}
                          value={editRrule}
                          onChange={(e) => setEditRrule(e.target.value)}
                        >
                          {RRULE_PRESETS.map((p) => (
                            <option key={p.value} value={p.value}>
                              {p.label}
                            </option>
                          ))}
                        </Select>
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditingRoutineId(null)}
                      >
                        Cancel
                      </Button>
                      <Button type="submit" size="sm" disabled={editSaving}>
                        {editSaving ? "Saving..." : "Save Routine"}
                      </Button>
                    </div>
                  </form>
                ) : null}

                {steps.length ? (
                  <ul className="space-y-2">
                    {steps.map((step) => {
                      const doneToday =
                        step.last_completed_date_local === todayLocalDate;
                      return (
                        <li
                          key={step.id}
                          className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-cream)]/65 px-4 py-2.5 text-sm"
                        >
                          <label className="flex items-center gap-3 cursor-pointer min-w-0">
                            <input
                              type="checkbox"
                              checked={doneToday}
                              onChange={() => toggleStepToday(routine.id, step)}
                              className="h-5 w-5 accent-[#111111]"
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
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-xs text-[var(--text-muted)] tabular-nums">
                              {step.duration_minutes}m
                            </span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                handleDeleteStep(routine.id, step.id)
                              }
                            >
                              Delete
                            </Button>
                          </div>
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
