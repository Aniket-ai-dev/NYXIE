"use client";

import { useState } from "react";
import { apiMutate } from "@/lib/client/api";
import type { DailyMood } from "@/modules/daily/types";
import {
  BrutalBottomSheet,
  Button,
  Input,
  Label,
  StatusBanner,
} from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

const MOODS: Array<{ id: DailyMood; label: string }> = [
  { id: "great", label: "Great" },
  { id: "good", label: "Good" },
  { id: "okay", label: "Okay" },
  { id: "low", label: "Low" },
  { id: "stressed", label: "Stressed" },
];

export function DailyCheckoutModal({
  open,
  onClose,
  todayLocal,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  todayLocal: string;
  onSaved?: () => void;
}) {
  const [mood, setMood] = useState<DailyMood | null>(null);
  const [wentWell, setWentWell] = useState("");
  const [difficult, setDifficult] = useState("");
  const [improveTomorrow, setImproveTomorrow] = useState("");
  const [tomorrowPriority, setTomorrowPriority] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiMutate("/api/daily", {
        method: "PATCH",
        body: {
          date: todayLocal,
          mood,
          went_well: wentWell,
          difficult,
          improve_tomorrow: improveTomorrow,
          tomorrow_priorities: tomorrowPriority.trim()
            ? [tomorrowPriority.trim()]
            : [],
          mark_checked_out: true,
        },
      });
      if (!res.ok) {
        setError(res.error ?? "Could not save daily check-out.");
        return;
      }
      setSuccess(`Daily check-out saved for ${todayLocal}.`);
      onSaved?.();
    } finally {
      setSaving(false);
    }
  }

  return (
    <BrutalBottomSheet
      open={open}
      onClose={onClose}
      title={`Daily Check-Out · ${todayLocal}`}
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <p className="text-xs text-[var(--text-secondary)]">
          Wrap up in under two minutes. Saved privately to your daily log.
        </p>
        {error ? <StatusBanner tone="error" message={error} /> : null}
        {success ? <StatusBanner tone="success" message={success} /> : null}

        <fieldset className="space-y-1.5">
          <legend className="text-xs font-extrabold">How did today feel?</legend>
          <div className="flex flex-wrap gap-1.5">
            {MOODS.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={mood === m.id}
                onClick={() => setMood(m.id)}
                className={cn(
                  "min-h-[36px] rounded-full border-2 px-3 text-xs font-bold cursor-pointer",
                  mood === m.id
                    ? "border-[#111111] bg-[#111111] text-[#F4D738]"
                    : "border-[var(--border-ink)] bg-[var(--surface-elevated)] hover:bg-[#FDFD96] hover:text-[#111111]"
                )}
              >
                {m.label}
              </button>
            ))}
          </div>
        </fieldset>

        <div>
          <Label htmlFor="co-well">What went well?</Label>
          <Input
            id="co-well"
            placeholder="One or two wins from today..."
            value={wentWell}
            onChange={(e) => setWentWell(e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="co-difficult">What was difficult?</Label>
          <Input
            id="co-difficult"
            placeholder="Any blocker or friction..."
            value={difficult}
            onChange={(e) => setDifficult(e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="co-improve">What can improve tomorrow?</Label>
          <Input
            id="co-improve"
            placeholder="One small adjustment..."
            value={improveTomorrow}
            onChange={(e) => setImproveTomorrow(e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="co-next">Top priority for tomorrow</Label>
          <Input
            id="co-next"
            placeholder="First thing to focus on tomorrow..."
            value={tomorrowPriority}
            onChange={(e) => setTomorrowPriority(e.target.value)}
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            Close
          </Button>
          <Button type="submit" variant="primary" size="sm" disabled={saving}>
            {saving ? "Saving..." : "Complete Check-Out"}
          </Button>
        </div>
      </form>
    </BrutalBottomSheet>
  );
}
