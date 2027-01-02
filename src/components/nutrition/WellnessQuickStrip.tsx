"use client";

import { useState } from "react";
import { BookOpen, Brain, Droplets, Dumbbell, Moon } from "lucide-react";
import { apiMutate } from "@/lib/client/api";
import type { DailyWellnessSnapshot } from "@/modules/daily/types";
import { Button, Input, Label, StatusBanner } from "@/components/ui/primitives";

export function WellnessQuickStrip({
  initial,
  compact = false,
}: {
  initial: DailyWellnessSnapshot;
  compact?: boolean;
}) {
  const [snapshot, setSnapshot] = useState<DailyWellnessSnapshot>(initial);
  const [sleep, setSleep] = useState(
    initial.wellness.sleep_minutes !== null ? String(initial.wellness.sleep_minutes) : ""
  );
  const [exercise, setExercise] = useState(
    initial.wellness.exercise_minutes !== null
      ? String(initial.wellness.exercise_minutes)
      : ""
  );
  const [reading, setReading] = useState(
    initial.wellness.reading_minutes !== null ? String(initial.wellness.reading_minutes) : ""
  );
  const [mindfulness, setMindfulness] = useState(
    initial.wellness.mindfulness_minutes !== null
      ? String(initial.wellness.mindfulness_minutes)
      : ""
  );
  const [busy, setBusy] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function addWater(deltaMl: number) {
    setBusy(true);
    setError(null);
    try {
      const res = await apiMutate<DailyWellnessSnapshot>("/api/wellness", {
        method: "PATCH",
        body: { date: snapshot.date_local, water_delta_ml: deltaMl },
      });
      if (!res.ok || !res.data) {
        setError(res.error ?? "Could not update hydration.");
        return;
      }
      setSnapshot(res.data);
      setAnnouncement(
        `${deltaMl > 0 ? "Added" : "Removed"} ${Math.abs(deltaMl)} ml water. Total ${res.data.water_ml} ml.`
      );
    } finally {
      setBusy(false);
    }
  }

  async function saveWellnessMinutes(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const parseOpt = (val: string) => {
      const trimmed = val.trim();
      if (!trimmed) return null;
      const n = Number(trimmed);
      return Number.isFinite(n) && n >= 0 ? Math.min(1440, Math.round(n)) : null;
    };
    try {
      const res = await apiMutate<DailyWellnessSnapshot>("/api/wellness", {
        method: "PATCH",
        body: {
          date: snapshot.date_local,
          sleep_minutes: parseOpt(sleep),
          exercise_minutes: parseOpt(exercise),
          reading_minutes: parseOpt(reading),
          mindfulness_minutes: parseOpt(mindfulness),
        },
      });
      if (!res.ok || !res.data) {
        setError(res.error ?? "Could not save wellness logs.");
        return;
      }
      setSnapshot(res.data);
      setAnnouncement("Daily wellness metrics saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>
      {error ? <StatusBanner tone="error" message={error} /> : null}

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-[var(--border-ink)] bg-[#A7DBD8] px-3.5 py-2.5 text-[#111111]">
        <div className="flex items-center gap-2 text-xs font-extrabold tabular-nums">
          <Droplets className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Water: {snapshot.water_ml} ml</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={busy || snapshot.water_ml <= 0}
            aria-label="Subtract 250ml water"
            onClick={() => addWater(-250)}
            className="min-h-[34px] rounded-xl border-2 border-[#111111] bg-[#FFFDF7] px-2.5 text-xs font-extrabold text-[#111111] hover:bg-[#FFB2EF] disabled:opacity-40 cursor-pointer"
          >
            -250ml
          </button>
          <button
            type="button"
            disabled={busy}
            aria-label="Add 250ml water"
            onClick={() => addWater(250)}
            className="min-h-[34px] rounded-xl border-2 border-[#111111] bg-[#F4D738] px-3 text-xs font-extrabold text-[#111111] shadow-[1px_1px_0_#111111] hover:bg-[#FFDB58] disabled:opacity-40 cursor-pointer"
          >
            +250ml
          </button>
        </div>
      </div>

      {compact ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs font-bold tabular-nums">
          <div className="rounded-xl border border-[var(--border-ink)] bg-[var(--surface-elevated)] px-2.5 py-2 flex items-center gap-1.5">
            <Moon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {snapshot.wellness.sleep_minutes !== null
                ? `${snapshot.wellness.sleep_minutes}m sleep`
                : "No sleep log"}
            </span>
          </div>
          <div className="rounded-xl border border-[var(--border-ink)] bg-[var(--surface-elevated)] px-2.5 py-2 flex items-center gap-1.5">
            <Dumbbell className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {snapshot.wellness.exercise_minutes !== null
                ? `${snapshot.wellness.exercise_minutes}m move`
                : "No exercise"}
            </span>
          </div>
          <div className="rounded-xl border border-[var(--border-ink)] bg-[var(--surface-elevated)] px-2.5 py-2 flex items-center gap-1.5">
            <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {snapshot.wellness.reading_minutes !== null
                ? `${snapshot.wellness.reading_minutes}m read`
                : "No reading"}
            </span>
          </div>
          <div className="rounded-xl border border-[var(--border-ink)] bg-[var(--surface-elevated)] px-2.5 py-2 flex items-center gap-1.5">
            <Brain className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {snapshot.wellness.mindfulness_minutes !== null
                ? `${snapshot.wellness.mindfulness_minutes}m calm`
                : "No calm log"}
            </span>
          </div>
        </div>
      ) : (
        <form onSubmit={saveWellnessMinutes} className="space-y-3">
          <p className="text-xs text-[var(--text-secondary)]">
            Hydration is saved in your nutrition log; sleep, exercise, reading,
            and mindfulness are stored separately in your daily log.
          </p>
          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <Label htmlFor="w-sleep">Sleep (mins)</Label>
              <Input
                id="w-sleep"
                type="number"
                min={0}
                max={1440}
                placeholder="e.g. 450"
                value={sleep}
                onChange={(e) => setSleep(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="w-exercise">Exercise (mins)</Label>
              <Input
                id="w-exercise"
                type="number"
                min={0}
                max={1440}
                placeholder="e.g. 30"
                value={exercise}
                onChange={(e) => setExercise(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="w-reading">Reading (mins)</Label>
              <Input
                id="w-reading"
                type="number"
                min={0}
                max={1440}
                placeholder="e.g. 20"
                value={reading}
                onChange={(e) => setReading(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="w-mindfulness">Mindfulness (mins)</Label>
              <Input
                id="w-mindfulness"
                type="number"
                min={0}
                max={1440}
                placeholder="e.g. 10"
                value={mindfulness}
                onChange={(e) => setMindfulness(e.target.value)}
              />
            </div>
          </div>
          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={busy}>
              {busy ? "Saving..." : "Save Wellness Minutes"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
