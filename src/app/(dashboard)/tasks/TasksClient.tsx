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
import {
  formatUtcInUserTz,
  getLocalDateKey,
  localDateTimeToUtcIso,
} from "@/lib/date";
import { mutateWithOfflineFallback } from "@/lib/offline/sync-engine";
import { cn } from "@/lib/utils";
import { RRULE_PRESETS } from "@/modules/routine/rrule";
import type { TaskColorTag, TaskPriority, TaskRow } from "@/modules/routine/types";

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

  async function toggleComplete(task: TaskRow) {
    const nextStatus = task.status === "completed" ? "todo" : "completed";
    await fetch(`/api/tasks/${task.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    router.refresh();
  }

  async function snoozeOneHour(task: TaskRow) {
    const target = computeTaskSnoozeIso(task.due_at);
    await fetch(`/api/tasks/${task.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status: "snoozed",
        snoozed_until: target,
        due_at: target,
      }),
    });
    router.refresh();
  }

  async function handleDelete(id: string) {
    await fetch(`/api/tasks/${id}`, { method: "DELETE" });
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
                    "inline-flex h-8 w-8 items-center justify-center rounded-full border-2 cursor-pointer transition-transform",
                    colorTag === c.value
                      ? "border-[#111111] bg-white scale-110 shadow-[2px_2px_0_#111111]"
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
            {filteredTasks.map((task) => (
              <li
                key={task.id}
                className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    aria-label={`Complete ${task.title}`}
                    checked={task.status === "completed"}
                    onChange={() => toggleComplete(task)}
                    className="mt-1 h-4 w-4 accent-[#111111]"
                  />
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
                          task.priority === "urgent" || task.priority === "high"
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
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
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
              </li>
            ))}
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
