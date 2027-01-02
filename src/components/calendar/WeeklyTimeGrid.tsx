"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Clock } from "lucide-react";
import { apiMutate } from "@/lib/client/api";
import { localDateTimeToUtcIso } from "@/lib/date";
import type { TimelineItem } from "@/components/dashboard/types";
import {
  BrutalBottomSheet,
  Button,
  Input,
  Label,
  StatusBanner,
} from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

function addDays(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

function getMonday(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return addDays(dateKey, dow === 0 ? -6 : 1 - dow);
}

function shiftHHMM(hhmm: string, deltaMins: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  const total = Math.max(0, Math.min(23 * 60 + 30, (h || 0) * 60 + (m || 0) + deltaMins));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/**
 * Keyboard-accessible Weekly Time Grid built on top of the existing unified
 * Calendar items (zero duplicate scheduling system). Supports Alt+Arrow
 * keyboard nudging (±30 min / ±1 day) plus a Reschedule dialog.
 */
export function WeeklyTimeGrid({
  timezone,
  todayLocal,
  items,
}: {
  timezone: string;
  todayLocal: string;
  items: TimelineItem[];
}) {
  const router = useRouter();
  const [weekStart, setWeekStart] = useState(() => getMonday(todayLocal));
  const [mobileDay, setMobileDay] = useState(todayLocal);
  const [editing, setEditing] = useState<TimelineItem | null>(null);
  const [draftDate, setDraftDate] = useState(todayLocal);
  const [draftTime, setDraftTime] = useState("09:00");
  const [announcement, setAnnouncement] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const days = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart]
  );

  async function nudgeTask(item: TimelineItem, dayDelta: number, minDelta: number) {
    if (item.kind !== "task") {
      setAnnouncement("Only tasks can be nudged directly from the week grid.");
      return;
    }
    const nextDate = addDays(item.localDate, dayDelta);
    const nextTime = shiftHHMM(item.startTime || "09:00", minDelta);
    const startIso = localDateTimeToUtcIso(nextDate, nextTime, timezone);
    const endIso = new Date(
      new Date(startIso).getTime() + Math.max(15, item.durationMinutes) * 60_000
    ).toISOString();

    setBusyId(item.sourceId);
    setError(null);
    try {
      const res = await apiMutate(`/api/tasks/${item.sourceId}`, {
        method: "PATCH",
        body: { due_at: startIso, start_at: startIso, end_at: endIso },
      });
      if (!res.ok) {
        setError(res.error ?? "Could not reschedule task.");
        return;
      }
      setAnnouncement(`Moved ${item.title} to ${nextDate} at ${nextTime}.`);
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function saveRescheduleModal(e: React.FormEvent) {
    e.preventDefault();
    if (!editing || editing.kind !== "task") return;
    const startIso = localDateTimeToUtcIso(draftDate, draftTime, timezone);
    const endIso = new Date(
      new Date(startIso).getTime() + Math.max(15, editing.durationMinutes) * 60_000
    ).toISOString();
    setBusyId(editing.sourceId);
    setError(null);
    try {
      const res = await apiMutate(`/api/tasks/${editing.sourceId}`, {
        method: "PATCH",
        body: { due_at: startIso, start_at: startIso, end_at: endIso },
      });
      if (!res.ok) {
        setError(res.error ?? "Could not reschedule task.");
        return;
      }
      setAnnouncement(`Rescheduled ${editing.title} to ${draftDate} at ${draftTime}.`);
      setEditing(null);
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-3">
      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>
      {error ? <StatusBanner tone="error" message={error} /> : null}

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[18px] border-2 border-[var(--border-ink)] bg-[var(--surface-card)] px-4 py-2.5 shadow-[2px_2px_0_var(--shadow-ink)]">
        <div>
          <p className="text-sm font-extrabold">
            Week of {weekStart} – {addDays(weekStart, 6)}
          </p>
          <p className="text-[11px] font-medium text-[var(--text-secondary)]">
            Keyboard tip: focus a task block and press Alt+Arrows to shift ±30m or ±1 day.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            aria-label="Previous week"
            onClick={() => setWeekStart((w) => addDays(w, -7))}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => {
              setWeekStart(getMonday(todayLocal));
              setMobileDay(todayLocal);
            }}
          >
            This Week
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            aria-label="Next week"
            onClick={() => setWeekStart((w) => addDays(w, 7))}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* Mobile day switcher (< lg) */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 lg:hidden">
        {days.map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={mobileDay === d}
            onClick={() => setMobileDay(d)}
            className={cn(
              "min-h-[38px] shrink-0 rounded-xl border-2 px-3 text-xs font-bold cursor-pointer",
              mobileDay === d
                ? "border-[#111111] bg-[#F4D738] text-[#111111]"
                : "border-[var(--border-ink)] bg-[var(--surface-card)]"
            )}
          >
            {d.slice(5)}
          </button>
        ))}
      </div>

      {/* Desktop 7-column grid / Mobile active-day panel */}
      <div className="grid gap-2.5 lg:grid-cols-7">
        {days.map((day) => {
          const dayItems = items
            .filter((i) => i.localDate === day && i.status !== "archived")
            .sort((a, b) => a.startTime.localeCompare(b.startTime));
          const isToday = day === todayLocal;
          const hiddenOnMobile = day !== mobileDay;
          return (
            <div
              key={day}
              className={cn(
                "min-h-[160px] rounded-[18px] border-2 p-2.5 space-y-2",
                isToday
                  ? "border-[#111111] bg-[#FDFD96] text-[#111111]"
                  : "border-[var(--border-ink)] bg-[var(--surface-card)]",
                hiddenOnMobile && "hidden lg:block"
              )}
            >
              <p className="text-xs font-extrabold tabular-nums border-b border-current/15 pb-1">
                {day.slice(5)} {isToday ? "· Today" : ""}
              </p>
              {dayItems.length > 0 ? (
                <ul className="space-y-1.5">
                  {dayItems.map((it) => (
                    <li key={it.id}>
                      <button
                        type="button"
                        disabled={busyId === it.sourceId}
                        onKeyDown={(e) => {
                          if (!e.altKey) return;
                          if (e.key === "ArrowUp") {
                            e.preventDefault();
                            void nudgeTask(it, 0, -30);
                          } else if (e.key === "ArrowDown") {
                            e.preventDefault();
                            void nudgeTask(it, 0, 30);
                          } else if (e.key === "ArrowLeft") {
                            e.preventDefault();
                            void nudgeTask(it, -1, 0);
                          } else if (e.key === "ArrowRight") {
                            e.preventDefault();
                            void nudgeTask(it, 1, 0);
                          }
                        }}
                        onClick={() => {
                          if (it.kind === "task") {
                            setEditing(it);
                            setDraftDate(it.localDate);
                            setDraftTime(it.startTime || "09:00");
                          }
                        }}
                        className="w-full rounded-xl border border-[#111111] bg-[#FFFDF7] p-2 text-left text-[11px] text-[#111111] shadow-[1px_1px_0_#111111] hover:bg-[#BAFCA2] cursor-pointer"
                      >
                        <span className="flex items-center gap-1 font-extrabold tabular-nums">
                          <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                          {it.startTime}
                        </span>
                        <span className="block font-bold truncate mt-0.5">
                          {it.title}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[11px] opacity-60">Open</p>
              )}
            </div>
          );
        })}
      </div>

      <BrutalBottomSheet
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing ? `Reschedule: ${editing.title}` : "Reschedule Task"}
      >
        <form onSubmit={saveRescheduleModal} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="rs-date">Date</Label>
              <Input
                id="rs-date"
                type="date"
                value={draftDate}
                onChange={(e) => setDraftDate(e.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="rs-time">Time ({timezone})</Label>
              <Input
                id="rs-time"
                type="time"
                value={draftTime}
                onChange={(e) => setDraftTime(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm">
              Save Time
            </Button>
          </div>
        </form>
      </BrutalBottomSheet>
    </div>
  );
}
