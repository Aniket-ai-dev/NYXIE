"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Sparkles } from "lucide-react";
import { DifficultyStars, NeoAvatar } from "@/components/ui/neo-artwork";
import { Button, Input, StatusBanner } from "@/components/ui/primitives";
import { apiMutate } from "@/lib/client/api";
import type { HeroFocusData } from "./types";

function computeRemainingParts(
  targetIso: string | null,
  nowMs: number
): { days: string; hours: string; mins: string; overdue: boolean } {
  if (!targetIso) {
    return { days: "00", hours: "00", mins: "00", overdue: false };
  }
  const diffMs = new Date(targetIso).getTime() - nowMs;
  const overdue = diffMs < 0;
  const absMins = Math.floor(Math.abs(diffMs) / 60_000);
  const days = Math.floor(absMins / (60 * 24));
  const hours = Math.floor((absMins % (60 * 24)) / 60);
  const mins = absMins % 60;
  return {
    days: String(Math.min(99, days)).padStart(2, "0"),
    hours: String(hours).padStart(2, "0"),
    mins: String(mins).padStart(2, "0"),
    overdue,
  };
}

export function HeroCountdownCard({
  focus,
  displayName,
  avatarUrl,
  initialNowMs,
  onDemoComplete,
}: {
  focus: HeroFocusData | null;
  displayName: string;
  avatarUrl?: string | null;
  initialNowMs: number;
  onDemoComplete?: (focus: HeroFocusData, quickNote: string) => void;
}) {
  const router = useRouter();
  const [nowMs, setNowMs] = useState(initialNowMs);
  const [quickNote, setQuickNote] = useState("");
  const [completing, setCompleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(id);
  }, []);

  if (!focus) {
    return (
      <div className="rounded-[20px] border-2 border-[var(--border-ink)] bg-[var(--surface-card)] p-5 shadow-[3px_3px_0_var(--shadow-ink)] text-center space-y-3">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border-2 border-[#111111] bg-[#BAFCA2] shadow-[2px_2px_0_#111111]">
          <Sparkles className="h-5 w-5 text-[#111111]" />
        </div>
        <h2 className="text-lg font-extrabold tracking-tight">
          Clear Focus Queue
        </h2>
        <p className="text-xs text-[var(--text-secondary)]">
          No pending deadlines right now. Add a task or routine to start your
          countdown.
        </p>
        <div className="flex justify-center">
          <Link
            href="/tasks"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border-2 border-[#111111] bg-[#F4D738] px-5 text-sm font-bold text-[#111111] shadow-[3px_3px_0_#111111] hover:bg-[#FFDB58] brutal-press"
          >
            Add a Task
          </Link>
        </div>
      </div>
    );
  }

  const parts = computeRemainingParts(focus.targetIso, nowMs);

  async function handleComplete() {
    if (!focus || !focus.canCompleteDirect || completing) return;
    if (onDemoComplete) {
      onDemoComplete(focus, quickNote);
      setQuickNote("");
      return;
    }
    setCompleting(true);
    setErrorMsg(null);
    try {
      const res =
        focus.kind === "task"
          ? await apiMutate(`/api/tasks/${focus.sourceId}`, {
              method: "PATCH",
              body: {
                status: "completed",
                ...(quickNote.trim() ? { append_note: quickNote.trim() } : {}),
              },
            })
          : focus.kind === "reminder"
            ? await apiMutate(`/api/reminders/${focus.sourceId}`, {
                method: "PATCH",
                body: { status: "dismissed" },
              })
            : { ok: false, error: "Unsupported focus item." };
      if (!res.ok) {
        setErrorMsg(res.error ?? "Could not complete item.");
        return;
      }
      setQuickNote("");
      router.refresh();
    } finally {
      setCompleting(false);
    }
  }

  return (
    <section
      aria-label="Active focus countdown"
      className="rounded-[20px] border-2 border-[var(--border-ink)] bg-[var(--surface-card)] p-4 sm:p-5 shadow-[3px_3px_0_var(--shadow-ink)] space-y-4"
    >
      {/* Top Row: Title + Priority Stars */}
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0">
          <Link
            href={focus.href}
            className="text-base sm:text-lg font-extrabold leading-snug tracking-tight text-[var(--text-primary)] hover:underline line-clamp-2"
          >
            {focus.title}
          </Link>
          <p className="mt-0.5 text-xs font-medium text-[var(--text-secondary)]">
            {focus.subtitle}
          </p>
        </div>
        <DifficultyStars rating={focus.starRating} className="mt-0.5 shrink-0" />
      </div>

      {/* Owner / Module Pill Row */}
      <div className="flex items-center gap-3">
        <NeoAvatar
          displayName={displayName}
          avatarUrl={avatarUrl}
          size="sm"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-[var(--text-primary)] truncate">
              {displayName}
            </span>
            <span className="inline-flex items-center rounded-full border border-[#111111] bg-[#BAFCA2] px-2 py-0.5 text-[10px] font-extrabold text-[#111111]">
              {focus.badgeLabel}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] font-semibold text-[var(--text-muted)]">
            <span>{focus.metaLeft}</span>
            <span className={parts.overdue ? "text-[#FF6B6B] font-bold" : ""}>
              {parts.overdue ? "Overdue · " : ""}
              {focus.metaRight}
            </span>
          </div>
        </div>
      </div>

      {/* Signature Countdown Digit Boxes: Days : Hours : Mins */}
      <div className="flex items-center justify-center gap-2 sm:gap-3 pt-1">
        {[
          { value: parts.days, label: "Days" },
          { value: parts.hours, label: "Hours" },
          { value: parts.mins, label: "Mins" },
        ].map((unit, idx) => (
          <div key={unit.label} className="flex items-center gap-2 sm:gap-3">
            <div className="flex flex-col items-center">
              <div className="flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-elevated)] text-2xl sm:text-[28px] font-extrabold text-[var(--text-primary)] shadow-[2px_3px_0_var(--shadow-ink)] tabular-nums">
                {unit.value}
              </div>
              <span className="mt-1.5 text-[11px] font-extrabold text-[#FF6B6B]">
                {unit.label}
              </span>
            </div>
            {idx < 2 ? (
              <span
                aria-hidden="true"
                className="-mt-5 text-2xl font-black text-[#FF6B6B]"
              >
                :
              </span>
            ) : null}
          </div>
        ))}
      </div>

      {/* Optional Quick Note & Signature Yellow CTA */}
      {errorMsg ? <StatusBanner tone="error" message={errorMsg} /> : null}
      {focus.canCompleteDirect ? (
        <div className="space-y-3 pt-1">
          {focus.kind === "task" ? (
            <Input
              aria-label="Completion note (optional)"
              value={quickNote}
              onChange={(e) => setQuickNote(e.target.value)}
              placeholder="Add quick completion note (optional)"
              className="text-center"
            />
          ) : null}
          <Button
            type="button"
            variant="primary"
            size="md"
            disabled={completing}
            onClick={handleComplete}
            className="w-full"
          >
            <Check className="h-4 w-4 stroke-[2.5]" />
            {completing
              ? "Updating..."
              : focus.kind === "task"
                ? "I'm Done!"
                : "Dismiss Alert"}
          </Button>
        </div>
      ) : (
        <div className="pt-1">
          <Link
            href={focus.href}
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border-2 border-[#111111] bg-[#F4D738] px-4 text-sm font-bold text-[#111111] shadow-[3px_3px_0_#111111] hover:bg-[#FFDB58] brutal-press"
          >
            Open {focus.kind === "routine" ? "Routine" : "Goal"}
          </Link>
        </div>
      )}
    </section>
  );
}
