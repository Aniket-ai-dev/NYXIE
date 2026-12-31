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
  PASTEL_TONE_STYLES,
  Select,
  StatusBanner,
} from "@/components/ui/primitives";
import { apiMutate } from "@/lib/client/api";
import {
  formatUtcInUserTz,
  getLocalDateKey,
  getLocalTimeKey,
  localDateTimeToUtcIso,
} from "@/lib/date";
import { mutateWithOfflineFallback } from "@/lib/offline/sync-engine";
import { cn } from "@/lib/utils";
import { RRULE_PRESETS } from "@/modules/routine/rrule";
import type {
  TaskChecklistItem,
  TaskColorTag,
  TaskPriority,
  TaskRow,
} from "@/modules/routine/types";

const TASK_COLOR_OPTIONS: Array<{ value: TaskColorTag; hex: string; label: string }> = [
  { value: "lavender", hex: "#B392F0", label: "Lavender" },
  { value: "yellow", hex: "#FFE680", label: "Yellow" },
  { value: "blue", hex: "#87CEFA", label: "Blue" },
  { value: "pink", hex: "#FF88A8", label: "Pink" },
  { value: "mint", hex: "#8CF89E", label: "Mint" },
  { value: "salmon", hex: "#FF9377", label: "Salmon" },
];

function computeTaskSnoozeIso(dueAt: string | null): string {
  const base = dueAt ? new Date(dueAt).getTime() : Date.now();
  return new Date(Math.max(base, Date.now()) + 60 * 60 * 1000).toISOString();
}

export function TasksClient({
  timezone,
  tasks,
  initialNowMs,
}: {
  timezone: string;
  tasks: TaskRow[];
  initialNowMs: number;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"upcoming" | "overdue" | "completed">("upcoming");
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [dueDate, setDueDate] = useState(() =>
    getLocalDateKey(new Date(initialNowMs + 60 * 60 * 1000), timezone)
  );
  const [dueTime, setDueTime] = useState(() =>
    formatUtcInUserTz(new Date(initialNowMs + 60 * 60 * 1000), timezone, "HH:mm")
  );
  const [rruleText, setRruleText] = useState("");
  const [estMinutes, setEstMinutes] = useState("30");
  const [colorTag, setColorTag] = useState<TaskColorTag>("lavender");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editPriority, setEditPriority] = useState<TaskPriority>("medium");
  const [editDueDate, setEditDueDate] = useState("");
  const [editDueTime, setEditDueTime] = useState("18:00");
  const [editNotes, setEditNotes] = useState("");
  const [editChecklist, setEditChecklist] = useState<TaskChecklistItem[]>([]);
  const [newCheckLabel, setNewCheckLabel] = useState("");
  const [editSaving, setEditSaving] = useState(false);

  const filteredTasks = tasks.filter((t) => {
    if (tab === "completed") return t.status === "completed";
    if (t.status === "completed" || t.status === "archived") return false;
    const dueMs = t.due_at
      ? new Date(t.due_at).getTime()
      : Number.MAX_SAFE_INTEGER;
    if (tab === "overdue") return t.due_at !== null && dueMs < initialNowMs;
    return t.due_at === null || dueMs >= initialNowMs;
  });

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const dueAtUtc = dueDate
        ? localDateTimeToUtcIso(dueDate, dueTime || "18:00", timezone)
        : null;
      const result = await mutateWithOfflineFallback({
        endpoint: "/api/tasks",
        method: "POST",
        payload: {
          title,
          notes: "",
          category: "Personal",
          priority,
          status: "todo",
          due_at: dueAtUtc,
          estimated_minutes: Number(estMinutes) || null,
          rrule_text: rruleText || null,
          timezone,
          color_tag: colorTag,
        },
        entityType: "task",
        title: `Task: ${title}`,
      });

      if (result.queuedOffline) {
        window.dispatchEvent(new Event("lifeos:queue-updated"));
        setTitle("");
        return;
      }

      if (!result.responseOk) {
        throw new Error(result.error ?? "Failed to create task.");
      }
      setTitle("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save task.");
    } finally {
      setSaving(false);
    }
  }

  function beginEditTask(task: TaskRow) {
    setError(null);
    setEditingTaskId(task.id);
    setEditTitle(task.title);
    setEditPriority(task.priority);
    setEditNotes(task.notes ?? "");
    setEditDueDate(task.due_at ? getLocalDateKey(task.due_at, timezone) : "");
    setEditDueTime(task.due_at ? getLocalTimeKey(task.due_at, timezone) : "18:00");
    setEditChecklist(task.checklist ? task.checklist.map((c) => ({ ...c })) : []);
    setNewCheckLabel("");
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingTaskId || !editTitle.trim() || editSaving) return;
    setEditSaving(true);
    setError(null);
    try {
      const dueAtUtc = editDueDate
        ? localDateTimeToUtcIso(editDueDate, editDueTime || "18:00", timezone)
        : null;
      const res = await apiMutate(`/api/tasks/${editingTaskId}`, {
        method: "PATCH",
        body: {
          title: editTitle.trim(),
          priority: editPriority,
          notes: editNotes,
          due_at: dueAtUtc,
          checklist: editChecklist.filter((c) => c.label.trim().length > 0),
        },
      });
      if (!res.ok) {
        setError(res.error ?? "Could not update task.");
        return;
      }
      setEditingTaskId(null);
      router.refresh();
    } finally {
      setEditSaving(false);
    }
  }

  async function toggleComplete(task: TaskRow) {
    setError(null);
    const nextStatus = task.status === "completed" ? "todo" : "completed";
    const res = await apiMutate(`/api/tasks/${task.id}`, {
      method: "PATCH",
      body: { status: nextStatus },
    });
    if (!res.ok) {
      setError(res.error ?? "Could not update task status.");
      return;
    }
    router.refresh();
  }

  async function snoozeOneHour(task: TaskRow) {
    setError(null);
    const target = computeTaskSnoozeIso(task.due_at);
    const res = await apiMutate(`/api/tasks/${task.id}`, {
      method: "PATCH",
      body: {
        status: "snoozed",
        snoozed_until: target,
        due_at: target,
      },
    });
    if (!res.ok) {
      setError(res.error ?? "Could not snooze task.");
      return;
    }
    router.refresh();
  }

  async function handleDelete(id: string) {
    setError(null);
    const res = await apiMutate(`/api/tasks/${id}`, { method: "DELETE" });
    if (!res.ok) {
      setError(res.error ?? "Could not delete task.");
      return;
    }
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <EditorialCard>
        <h2 className="text-lg font-semibold">Add Task</h2>
        <form onSubmit={handleCreateTask} className="mt-4 space-y-4">
          {error ? <StatusBanner tone="error" message={error} /> : null}
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <Label htmlFor="task-title">Task Title</Label>
              <Input
                id="task-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Pay electricity bill"
                required
              />
            </div>
            <div>
              <Label htmlFor="task-priority">Priority</Label>
              <Select
                id="task-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="task-mins">Est. Minutes</Label>
              <Input
                id="task-mins"
                type="number"
                min={0}
                value={estMinutes}
                onChange={(e) => setEstMinutes(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="task-date">Due Date ({timezone})</Label>
              <Input
                id="task-date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="task-time">Due Time</Label>
              <Input
                id="task-time"
                type="time"
                value={dueTime}
                onChange={(e) => setDueTime(e.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="task-rrule">Recurrence (Optional)</Label>
              <Select
                id="task-rrule"
                value={rruleText}
                onChange={(e) => setRruleText(e.target.value)}
              >
                <option value="">One-time task</option>
                {RRULE_PRESETS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                Card Color:
              </span>
              {TASK_COLOR_OPTIONS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  aria-label={`Card color ${c.label}`}
                  onClick={() => setColorTag(c.value)}
                  className={cn(
                    "inline-flex h-11 w-11 items-center justify-center rounded-full border-2 cursor-pointer transition-transform",
                    colorTag === c.value
                      ? "border-[#111111] bg-white scale-105 shadow-[2px_2px_0_#111111]"
                      : "border-transparent hover:border-[#111111]/40"
                  )}
                >
                  <span
                    style={{ backgroundColor: c.hex }}
                    className="h-5 w-5 rounded-full border border-[#111111]"
                  />
                </button>
              ))}
            </div>
            <Button type="submit" disabled={saving}>
              {saving ? "Adding..." : "Add Task"}
            </Button>
          </div>
        </form>
      </EditorialCard>

      <div className="flex flex-wrap gap-2">
        {(["upcoming", "overdue", "completed"] as const).map((t) => (
          <Button
            key={t}
            type="button"
            variant={tab === t ? "primary" : "secondary"}
            size="sm"
            onClick={() => setTab(t)}
          >
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </Button>
        ))}
      </div>

      {filteredTasks.length ? (
        <EditorialCard>
          <ul className="divide-y divide-[var(--border-subtle)]">
            {filteredTasks.map((task) => {
              const isEditing = editingTaskId === task.id;
              return (
                <li key={task.id} className="py-3.5 space-y-3">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-1.5">
                      <label className="inline-flex h-11 w-11 -ml-2 -my-1.5 shrink-0 items-center justify-center rounded-xl cursor-pointer hover:bg-[var(--bg-cream)]">
                        <input
                          type="checkbox"
                          aria-label={`Complete ${task.title}`}
                          checked={task.status === "completed"}
                          onChange={() => toggleComplete(task)}
                          className="h-5 w-5 accent-[#111111] cursor-pointer"
                        />
                      </label>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          {task.color_tag ? (
                            <span
                              aria-hidden="true"
                              className={cn(
                                "h-2.5 w-2.5 rounded-full shrink-0",
                                PASTEL_TONE_STYLES[task.color_tag].dot
                              )}
                            />
                          ) : null}
                          <span
                            className={
                              task.status === "completed"
                                ? "font-medium line-through text-[var(--text-muted)]"
                                : "font-medium"
                            }
                          >
                            {task.title}
                          </span>
                          <Badge
                            tone={
                              task.priority === "urgent" ||
                              task.priority === "high"
                                ? "danger"
                                : "neutral"
                            }
                          >
                            {task.priority}
                          </Badge>
                          {task.rrule_text ? (
                            <Badge tone="brand">Recurring</Badge>
                          ) : null}
                        </div>
                        <p className="mt-1 text-xs text-[var(--text-muted)]">
                          {task.due_at
                            ? formatUtcInUserTz(task.due_at, timezone)
                            : "No due date"}
                          {task.estimated_minutes
                            ? ` · ${task.estimated_minutes}m`
                            : ""}
                          {task.checklist?.length
                            ? ` · ${task.checklist.filter((c) => c.done).length}/${task.checklist.length} steps`
                            : ""}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          isEditing ? setEditingTaskId(null) : beginEditTask(task)
                        }
                      >
                        {isEditing ? "Cancel" : "Edit"}
                      </Button>
                      {task.status !== "completed" ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => snoozeOneHour(task)}
                        >
                          Snooze +1h
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDelete(task.id)}
                      >
                        Delete
                      </Button>
                    </div>
                  </div>

                  {isEditing ? (
                    <form
                      onSubmit={handleSaveEdit}
                      className="rounded-2xl border-2 border-[var(--border-ink)] bg-[var(--bg-cream)] p-3.5 space-y-3"
                    >
                      <div className="grid gap-3 sm:grid-cols-3">
                        <div className="sm:col-span-2">
                          <Label htmlFor={`edit-task-title-${task.id}`}>
                            Title
                          </Label>
                          <Input
                            id={`edit-task-title-${task.id}`}
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            required
                          />
                        </div>
                        <div>
                          <Label htmlFor={`edit-task-prio-${task.id}`}>
                            Priority
                          </Label>
                          <Select
                            id={`edit-task-prio-${task.id}`}
                            value={editPriority}
                            onChange={(e) =>
                              setEditPriority(e.target.value as TaskPriority)
                            }
                          >
                            <option value="low">Low</option>
                            <option value="medium">Medium</option>
                            <option value="high">High</option>
                            <option value="urgent">Urgent</option>
                          </Select>
                        </div>
                        <div>
                          <Label htmlFor={`edit-task-date-${task.id}`}>
                            Due Date
                          </Label>
                          <Input
                            id={`edit-task-date-${task.id}`}
                            type="date"
                            value={editDueDate}
                            onChange={(e) => setEditDueDate(e.target.value)}
                          />
                        </div>
                        <div>
                          <Label htmlFor={`edit-task-time-${task.id}`}>
                            Due Time
                          </Label>
                          <Input
                            id={`edit-task-time-${task.id}`}
                            type="time"
                            value={editDueTime}
                            onChange={(e) => setEditDueTime(e.target.value)}
                          />
                        </div>
                        <div>
                          <Label htmlFor={`edit-task-notes-${task.id}`}>
                            Notes
                          </Label>
                          <Input
                            id={`edit-task-notes-${task.id}`}
                            value={editNotes}
                            onChange={(e) => setEditNotes(e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="space-y-2">
                        <span className="block text-xs font-bold uppercase text-[var(--text-muted)]">
                          Checklist
                        </span>
                        {editChecklist.map((step, sIdx) => (
                          <div
                            key={step.id}
                            className="flex items-center gap-2"
                          >
                            <input
                              type="checkbox"
                              checked={step.done}
                              onChange={() =>
                                setEditChecklist((prev) =>
                                  prev.map((c, idx) =>
                                    idx === sIdx ? { ...c, done: !c.done } : c
                                  )
                                )
                              }
                              className="h-4 w-4 accent-[#111111]"
                            />
                            <Input
                              aria-label={`Checklist step ${sIdx + 1}`}
                              value={step.label}
                              onChange={(e) =>
                                setEditChecklist((prev) =>
                                  prev.map((c, idx) =>
                                    idx === sIdx
                                      ? { ...c, label: e.target.value }
                                      : c
                                  )
                                )
                              }
                            />
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setEditChecklist((prev) =>
                                  prev.filter((_, idx) => idx !== sIdx)
                                )
                              }
                            >
                              Remove
                            </Button>
                          </div>
                        ))}
                        <div className="flex gap-2">
                          <Input
                            aria-label="New checklist step"
                            placeholder="Add checklist item..."
                            value={newCheckLabel}
                            onChange={(e) => setNewCheckLabel(e.target.value)}
                          />
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              const lbl = newCheckLabel.trim();
                              if (!lbl) return;
                              setEditChecklist((prev) => [
                                ...prev,
                                { id: crypto.randomUUID(), label: lbl, done: false },
                              ]);
                              setNewCheckLabel("");
                            }}
                          >
                            Add Step
                          </Button>
                        </div>
                      </div>

                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditingTaskId(null)}
                        >
                          Cancel
                        </Button>
                        <Button type="submit" size="sm" disabled={editSaving}>
                          {editSaving ? "Saving..." : "Save Changes"}
                        </Button>
                      </div>
                    </form>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </EditorialCard>
      ) : (
        <EmptyState
          title={`No ${tab} tasks`}
          description="Add one-time or recurring tasks above to keep your day structured."
        />
      )}
    </div>
  );
}
