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
  StripedProgressBar,
} from "@/components/ui/primitives";
import { apiMutate } from "@/lib/client/api";
import type {
  GoalCategory,
  GoalMilestoneRow,
  GoalRow,
} from "@/modules/goals/types";

export function GoalsClient({
  goals,
  milestonesByGoal,
}: {
  goals: GoalRow[];
  milestonesByGoal: Record<string, GoalMilestoneRow[]>;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<GoalCategory>("financial");
  const [targetValue, setTargetValue] = useState("100000");
  const [unitLabel, setUnitLabel] = useState("INR");
  const [deadline, setDeadline] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [milestoneDrafts, setMilestoneDrafts] = useState<
    Record<string, string>
  >({});
  const [progressDrafts, setProgressDrafts] = useState<Record<string, string>>(
    {}
  );
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editTarget, setEditTarget] = useState("100");
  const [editUnit, setEditUnit] = useState("INR");
  const [editDeadline, setEditDeadline] = useState("");
  const [editSaving, setEditSaving] = useState(false);

  async function handleCreateGoal(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/goals", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          title,
          description: "",
          category,
          target_value: Number(targetValue) || 100,
          current_value: 0,
          unit_label: unitLabel || "%",
          deadline: deadline || null,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Failed to create goal.");
      setTitle("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save goal.");
    } finally {
      setSaving(false);
    }
  }

  function beginEditGoal(goal: GoalRow) {
    setError(null);
    setEditingGoalId(goal.id);
    setEditTitle(goal.title);
    setEditTarget(String(goal.target_value));
    setEditUnit(goal.unit_label);
    setEditDeadline(goal.deadline ?? "");
  }

  async function handleSaveGoalEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingGoalId || !editTitle.trim() || editSaving) return;
    setEditSaving(true);
    setError(null);
    try {
      const res = await apiMutate(`/api/goals/${editingGoalId}`, {
        method: "PATCH",
        body: {
          title: editTitle.trim(),
          target_value: Number(editTarget) || 100,
          unit_label: editUnit.trim() || "%",
          deadline: editDeadline || null,
        },
      });
      if (!res.ok) {
        setError(res.error ?? "Could not update goal.");
        return;
      }
      setEditingGoalId(null);
      router.refresh();
    } finally {
      setEditSaving(false);
    }
  }

  async function handleUpdateProgress(goal: GoalRow) {
    const val = Number(progressDrafts[goal.id] ?? goal.current_value);
    if (!Number.isFinite(val) || val < 0) return;
    setError(null);
    const res = await apiMutate(`/api/goals/${goal.id}`, {
      method: "PATCH",
      body: { current_value: val },
    });
    if (!res.ok) {
      setError(res.error ?? "Could not update goal progress.");
      return;
    }
    router.refresh();
  }

  async function handleAddMilestone(goalId: string) {
    const mTitle = (milestoneDrafts[goalId] ?? "").trim();
    if (!mTitle) return;
    setError(null);
    const res = await apiMutate(`/api/goals/${goalId}/milestones`, {
      method: "POST",
      headers: { "Idempotency-Key": crypto.randomUUID() },
      body: {
        title: mTitle,
        target_value: 0,
        sort_order: (milestonesByGoal[goalId] ?? []).length,
      },
    });
    if (!res.ok) {
      setError(res.error ?? "Could not add milestone.");
      return;
    }
    setMilestoneDrafts((prev) => ({ ...prev, [goalId]: "" }));
    router.refresh();
  }

  async function toggleMilestone(goalId: string, m: GoalMilestoneRow) {
    setError(null);
    const res = await apiMutate(`/api/goals/${goalId}/milestones`, {
      method: "PATCH",
      body: {
        milestoneId: m.id,
        is_completed: !m.is_completed,
      },
    });
    if (!res.ok) {
      setError(res.error ?? "Could not update milestone.");
      return;
    }
    router.refresh();
  }

  async function deleteMilestone(goalId: string, milestoneId: string) {
    setError(null);
    const res = await apiMutate(`/api/goals/${goalId}/milestones`, {
      method: "DELETE",
      body: { milestoneId },
    });
    if (!res.ok) {
      setError(res.error ?? "Could not delete milestone.");
      return;
    }
    router.refresh();
  }

  async function handleDelete(goalId: string) {
    setError(null);
    const res = await apiMutate(`/api/goals/${goalId}`, { method: "DELETE" });
    if (!res.ok) {
      setError(res.error ?? "Could not delete goal.");
      return;
    }
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <EditorialCard>
        <h2 className="text-lg font-semibold">Create Personal Goal</h2>
        <form onSubmit={handleCreateGoal} className="mt-4 space-y-4">
          {error ? <StatusBanner tone="error" message={error} /> : null}
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Label htmlFor="goal-title">Goal Title</Label>
              <Input
                id="goal-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Build 6-month Emergency Fund"
                required
              />
            </div>
            <div>
              <Label htmlFor="goal-cat">Category</Label>
              <Select
                id="goal-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as GoalCategory)}
              >
                <option value="financial">Financial</option>
                <option value="fitness">Fitness</option>
                <option value="learning">Learning</option>
                <option value="productivity">Productivity</option>
                <option value="personal">Personal</option>
                <option value="custom">Custom</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="goal-target">Target Value</Label>
              <Input
                id="goal-target"
                type="number"
                min={1}
                value={targetValue}
                onChange={(e) => setTargetValue(e.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="goal-unit">Unit</Label>
              <Input
                id="goal-unit"
                value={unitLabel}
                onChange={(e) => setUnitLabel(e.target.value)}
                placeholder="INR, km, books, %"
                required
              />
            </div>
            <div>
              <Label htmlFor="goal-deadline">Deadline (Optional)</Label>
              <Input
                id="goal-deadline"
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
              />
            </div>
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Create Goal"}
            </Button>
          </div>
        </form>
      </EditorialCard>

      {goals.length ? (
        <div className="space-y-4">
          {goals.map((goal) => {
            const pct =
              goal.target_value > 0
                ? Math.min(
                    100,
                    Math.round((goal.current_value * 100) / goal.target_value)
                  )
                : 0;
            const milestones = milestonesByGoal[goal.id] ?? [];
            const isEditing = editingGoalId === goal.id;
            return (
              <EditorialCard key={goal.id} className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-semibold">{goal.title}</h3>
                      <Badge tone="neutral">{goal.category}</Badge>
                      <Badge
                        tone={goal.status === "completed" ? "olive" : "brand"}
                      >
                        {goal.status}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
                      {goal.current_value} / {goal.target_value} {goal.unit_label}{" "}
                      ({pct}%)
                      {goal.deadline ? ` · Target date: ${goal.deadline}` : ""}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        isEditing ? setEditingGoalId(null) : beginEditGoal(goal)
                      }
                    >
                      {isEditing ? "Cancel" : "Edit"}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDelete(goal.id)}
                    >
                      Delete
                    </Button>
                  </div>
                </div>

                {isEditing ? (
                  <form
                    onSubmit={handleSaveGoalEdit}
                    className="rounded-2xl border-2 border-[var(--border-ink)] bg-[var(--bg-cream)] p-3.5 space-y-3"
                  >
                    <div className="grid gap-3 sm:grid-cols-4">
                      <div className="sm:col-span-2">
                        <Label htmlFor={`edit-goal-title-${goal.id}`}>
                          Goal Title
                        </Label>
                        <Input
                          id={`edit-goal-title-${goal.id}`}
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          required
                        />
                      </div>
                      <div>
                        <Label htmlFor={`edit-goal-target-${goal.id}`}>
                          Target
                        </Label>
                        <Input
                          id={`edit-goal-target-${goal.id}`}
                          type="number"
                          min={1}
                          value={editTarget}
                          onChange={(e) => setEditTarget(e.target.value)}
                          required
                        />
                      </div>
                      <div>
                        <Label htmlFor={`edit-goal-unit-${goal.id}`}>
                          Unit
                        </Label>
                        <Input
                          id={`edit-goal-unit-${goal.id}`}
                          value={editUnit}
                          onChange={(e) => setEditUnit(e.target.value)}
                          required
                        />
                      </div>
                      <div>
                        <Label htmlFor={`edit-goal-deadline-${goal.id}`}>
                          Deadline
                        </Label>
                        <Input
                          id={`edit-goal-deadline-${goal.id}`}
                          type="date"
                          value={editDeadline}
                          onChange={(e) => setEditDeadline(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditingGoalId(null)}
                      >
                        Cancel
                      </Button>
                      <Button type="submit" size="sm" disabled={editSaving}>
                        {editSaving ? "Saving..." : "Save Goal"}
                      </Button>
                    </div>
                  </form>
                ) : null}

                <div className="rounded-2xl border-2 border-[#111111] bg-[#BAFCA2] px-3.5 py-2.5">
                  <StripedProgressBar valuePct={pct} />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    aria-label={`Update progress for ${goal.title}`}
                    type="number"
                    min={0}
                    className="w-32"
                    value={progressDrafts[goal.id] ?? String(goal.current_value)}
                    onChange={(e) =>
                      setProgressDrafts((prev) => ({
                        ...prev,
                        [goal.id]: e.target.value,
                      }))
                    }
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => handleUpdateProgress(goal)}
                  >
                    Update Progress ({goal.unit_label})
                  </Button>
                </div>

                <div className="border-t border-[var(--border-subtle)] pt-3 space-y-2.5">
                  <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">
                    Milestones
                  </p>
                  {milestones.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2"
                    >
                      <label className="flex items-center gap-2.5 text-sm cursor-pointer min-w-0">
                        <input
                          type="checkbox"
                          checked={m.is_completed}
                          onChange={() => toggleMilestone(goal.id, m)}
                          className="h-5 w-5 accent-[#111111]"
                        />
                        <span
                          className={
                            m.is_completed
                              ? "line-through text-[var(--text-muted)]"
                              : ""
                          }
                        >
                          {m.title}
                        </span>
                      </label>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => deleteMilestone(goal.id, m.id)}
                      >
                        Delete
                      </Button>
                    </div>
                  ))}
                  <div className="flex flex-col sm:flex-row gap-2">
                    <Input
                      aria-label={`Add milestone to ${goal.title}`}
                      placeholder="Add milestone..."
                      value={milestoneDrafts[goal.id] ?? ""}
                      onChange={(e) =>
                        setMilestoneDrafts((prev) => ({
                          ...prev,
                          [goal.id]: e.target.value,
                        }))
                      }
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full sm:w-auto"
                      onClick={() => handleAddMilestone(goal.id)}
                    >
                      Add
                    </Button>
                  </div>
                </div>
              </EditorialCard>
            );
          })}
        </div>
      ) : (
        <EmptyState
          title="No personal goals yet"
          description="Set savings, fitness, learning, or personal milestones above."
        />
      )}
    </div>
  );
}
