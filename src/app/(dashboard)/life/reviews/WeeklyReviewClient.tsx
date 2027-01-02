"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { apiMutate } from "@/lib/client/api";
import type { IsoWeekPeriod } from "@/lib/reviews/period";
import type { ReviewRow } from "@/modules/reviews/types";
import {
  Button,
  EditorialCard,
  Input,
  Label,
  StatusBanner,
} from "@/components/ui/primitives";

export function WeeklyReviewClient({
  periods,
  reviewsById,
  initialSelectedId,
  initialMetrics,
  reminderDayLabel,
  reminderTimeLocal,
}: {
  periods: IsoWeekPeriod[];
  reviewsById: Record<string, ReviewRow>;
  initialSelectedId: string;
  initialMetrics: ReviewRow["metrics_snapshot"];
  reminderDayLabel: string;
  reminderTimeLocal: string;
}) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState(initialSelectedId);
  const existing = reviewsById[selectedId];
  const [q1, setQ1] = useState(existing?.reflection_q1 ?? "");
  const [q2, setQ2] = useState(existing?.reflection_q2 ?? "");
  const [q3, setQ3] = useState(existing?.reflection_q3 ?? "");
  const [p1, setP1] = useState(existing?.next_priorities[0] ?? "");
  const [p2, setP2] = useState(existing?.next_priorities[1] ?? "");
  const [p3, setP3] = useState(existing?.next_priorities[2] ?? "");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(
    null
  );

  const selectedPeriod =
    periods.find((p) => p.reviewId === selectedId) ?? periods[0]!;
  const metrics = existing?.metrics_snapshot ?? initialMetrics;

  function selectPeriod(id: string) {
    setSelectedId(id);
    const rev = reviewsById[id];
    setQ1(rev?.reflection_q1 ?? "");
    setQ2(rev?.reflection_q2 ?? "");
    setQ3(rev?.reflection_q3 ?? "");
    setP1(rev?.next_priorities[0] ?? "");
    setP2(rev?.next_priorities[1] ?? "");
    setP3(rev?.next_priorities[2] ?? "");
    setMsg(null);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const nextPriorities = [p1, p2, p3]
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await apiMutate<{ review: ReviewRow }>(
        `/api/life/reviews/${selectedId}`,
        {
          method: "PATCH",
          body: {
            kind: "weekly",
            reflection_q1: q1,
            reflection_q2: q2,
            reflection_q3: q3,
            next_priorities: nextPriorities,
            mark_completed: true,
          },
        }
      );
      if (!res.ok) {
        setMsg({
          tone: "error",
          text: res.error ?? "Could not save weekly review.",
        });
        return;
      }
      setMsg({
        tone: "success",
        text: `Saved weekly review ${selectedId} (${selectedPeriod.periodStartLocal} – ${selectedPeriod.periodEndLocal}).`,
      });
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="ISO weeks">
        {periods.map((p) => {
          const done = Boolean(reviewsById[p.reviewId]?.completed_at);
          const active = p.reviewId === selectedId;
          return (
            <button
              key={p.reviewId}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => selectPeriod(p.reviewId)}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border-2 px-3 text-xs font-bold cursor-pointer ${
                active
                  ? "border-[#111111] bg-[#F4D738] text-[#111111] shadow-[2px_2px_0_#111111]"
                  : "border-[var(--border-ink)] bg-[var(--surface-card)] hover:bg-[#FDFD96] hover:text-[#111111]"
              }`}
            >
              {done ? (
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : null}
              <span>
                W{String(p.isoWeek).padStart(2, "0")} ({p.periodStartLocal.slice(5)})
              </span>
            </button>
          );
        })}
      </div>

      <EditorialCard className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-extrabold">
              {selectedPeriod.reviewId} · Monday {selectedPeriod.periodStartLocal} to Sunday {selectedPeriod.periodEndLocal}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Reporting period is immutable ISO Monday–Sunday ({selectedPeriod.periodTimezone}).
              Reminder preference: {reminderDayLabel} at {reminderTimeLocal} (changing reminders never alters historical periods).
            </p>
          </div>
          {existing?.completed_at ? (
            <span className="rounded-full border border-[#111111] bg-[#BAFCA2] px-2.5 py-0.5 text-[11px] font-bold text-[#111111]">
              Completed
            </span>
          ) : (
            <span className="rounded-full border border-[#111111] bg-[#FDFD96] px-2.5 py-0.5 text-[11px] font-bold text-[#111111]">
              Pending
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs font-bold tabular-nums">
          <div className="rounded-xl border border-[var(--border-ink)] bg-[var(--surface-elevated)] p-3">
            <p className="text-[11px] text-[var(--text-muted)]">Completed Tasks</p>
            <p className="mt-1 text-xl font-black">{metrics.completed_tasks}</p>
          </div>
          <div className="rounded-xl border border-[var(--border-ink)] bg-[var(--surface-elevated)] p-3">
            <p className="text-[11px] text-[var(--text-muted)]">Habit Check-ins</p>
            <p className="mt-1 text-xl font-black">{metrics.habit_checkins}</p>
          </div>
          <div className="rounded-xl border border-[var(--border-ink)] bg-[var(--surface-elevated)] p-3">
            <p className="text-[11px] text-[var(--text-muted)]">Active Goals</p>
            <p className="mt-1 text-xl font-black">{metrics.active_goals}</p>
          </div>
          <div className="rounded-xl border border-[var(--border-ink)] bg-[var(--surface-elevated)] p-3">
            <p className="text-[11px] text-[var(--text-muted)]">Postponed Tasks</p>
            <p className="mt-1 text-xl font-black">{metrics.postponed_tasks}</p>
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-3.5">
          {msg ? <StatusBanner tone={msg.tone} message={msg.text} /> : null}
          <div>
            <Label htmlFor="wr-q1">What went well this week?</Label>
            <Input
              id="wr-q1"
              value={q1}
              onChange={(e) => setQ1(e.target.value)}
              placeholder="Key wins and moments that worked..."
            />
          </div>
          <div>
            <Label htmlFor="wr-q2">What got postponed or felt heavy?</Label>
            <Input
              id="wr-q2"
              value={q2}
              onChange={(e) => setQ2(e.target.value)}
              placeholder="Friction points or unfinished tasks..."
            />
          </div>
          <div>
            <Label htmlFor="wr-q3">What one change makes next week calmer?</Label>
            <Input
              id="wr-q3"
              value={q3}
              onChange={(e) => setQ3(e.target.value)}
              placeholder="One small adjustment..."
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label htmlFor="wr-p1">Next Week Priority 1</Label>
              <Input
                id="wr-p1"
                value={p1}
                onChange={(e) => setP1(e.target.value)}
                placeholder="Priority 1..."
              />
            </div>
            <div>
              <Label htmlFor="wr-p2">Next Week Priority 2</Label>
              <Input
                id="wr-p2"
                value={p2}
                onChange={(e) => setP2(e.target.value)}
                placeholder="Priority 2..."
              />
            </div>
            <div>
              <Label htmlFor="wr-p3">Next Week Priority 3</Label>
              <Input
                id="wr-p3"
                value={p3}
                onChange={(e) => setP3(e.target.value)}
                placeholder="Priority 3..."
              />
            </div>
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Weekly Review"}
            </Button>
          </div>
        </form>
      </EditorialCard>
    </div>
  );
}
