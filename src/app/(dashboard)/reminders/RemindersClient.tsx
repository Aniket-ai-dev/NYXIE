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
import {
  formatUtcInUserTz,
  getLocalDateKey,
  localDateTimeToUtcIso,
} from "@/lib/date";
import { RRULE_PRESETS } from "@/modules/routine/rrule";
import type { ReminderCategory, ReminderRow } from "@/modules/routine/types";

const CATEGORIES: ReminderCategory[] = [
  "routine",
  "task",
  "deadline",
  "bill",
  "budget_alert",
  "grocery",
  "meal",
  "water",
  "habit",
  "goal",
  "ai_insight",
  "daily_summary",
];

function computeReminderSnoozeIso(minutes: number): string {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

export function RemindersClient({
  timezone,
  reminders,
  initialNowMs,
}: {
  timezone: string;
  reminders: ReminderRow[];
  initialNowMs: number;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<ReminderCategory>("task");
  const [date, setDate] = useState(() =>
    getLocalDateKey(new Date(initialNowMs + 60 * 60 * 1000), timezone)
  );
  const [time, setTime] = useState(() =>
    formatUtcInUserTz(new Date(initialNowMs + 60 * 60 * 1000), timezone, "HH:mm")
  );
  const [rruleText, setRruleText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const remindAtUtc = localDateTimeToUtcIso(date, time, timezone);
      const res = await fetch("/api/reminders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          title,
          notes: "",
          category,
          remind_at: remindAtUtc,
          rrule_text: rruleText || null,
          timezone,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Failed to create reminder.");
      setTitle("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save reminder.");
    } finally {
      setSaving(false);
    }
  }

  async function snooze(rem: ReminderRow, minutes: number) {
    setError(null);
    const target = computeReminderSnoozeIso(minutes);
    const res = await apiMutate(`/api/reminders/${rem.id}`, {
      method: "PATCH",
      body: {
        status: "snoozed",
        snoozed_until: target,
        remind_at: target,
      },
    });
    if (!res.ok) {
      setError(res.error ?? "Could not snooze reminder.");
      return;
    }
    router.refresh();
  }

  async function dismiss(rem: ReminderRow) {
    setError(null);
    const res = await apiMutate(`/api/reminders/${rem.id}`, {
      method: "PATCH",
      body: { status: "dismissed" },
    });
    if (!res.ok) {
      setError(res.error ?? "Could not dismiss reminder.");
      return;
    }
    router.refresh();
  }

  async function remove(id: string) {
    setError(null);
    const res = await apiMutate(`/api/reminders/${id}`, { method: "DELETE" });
    if (!res.ok) {
      setError(res.error ?? "Could not delete reminder.");
      return;
    }
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <EditorialCard>
        <h2 className="text-lg font-semibold">Schedule Reminder</h2>
        <form onSubmit={handleCreate} className="mt-4 space-y-4">
          {error ? <StatusBanner tone="error" message={error} /> : null}
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <Label htmlFor="rem-title">Reminder Title</Label>
              <Input
                id="rem-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Drink water / Renew rent"
                required
              />
            </div>
            <div>
              <Label htmlFor="rem-cat">Category</Label>
              <Select
                id="rem-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as ReminderCategory)}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c.replace("_", " ")}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="rem-rrule">Recurrence</Label>
              <Select
                id="rem-rrule"
                value={rruleText}
                onChange={(e) => setRruleText(e.target.value)}
              >
                <option value="">One-time</option>
                {RRULE_PRESETS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="rem-date">Local Date ({timezone})</Label>
              <Input
                id="rem-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="rem-time">Local Time</Label>
              <Input
                id="rem-time"
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>
              {saving ? "Scheduling..." : "Create Reminder"}
            </Button>
          </div>
        </form>
      </EditorialCard>

      {reminders.length ? (
        <EditorialCard>
          <ul className="divide-y divide-[var(--border-subtle)]">
            {reminders.map((rem) => (
              <li
                key={rem.id}
                className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{rem.title}</span>
                    <Badge tone="gold">{rem.category.replace("_", " ")}</Badge>
                    <Badge tone={rem.status === "active" ? "olive" : "neutral"}>
                      {rem.status}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    {formatUtcInUserTz(rem.remind_at, timezone)}
                    {rem.rrule_text ? ` · ${formatRecurrenceLabel(rem.rrule_text)}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {rem.status !== "dismissed" ? (
                    <>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => snooze(rem, 30)}
                      >
                        Snooze 30m
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => dismiss(rem)}
                      >
                        Dismiss
                      </Button>
                    </>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => remove(rem.id)}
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
          title="No reminders scheduled"
          description="Schedule bills, hydration, grocery, or task reminders above."
        />
      )}
    </div>
  );
}
