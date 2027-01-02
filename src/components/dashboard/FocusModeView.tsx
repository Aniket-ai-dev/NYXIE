"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Circle,
  Pause,
  Play,
  RotateCcw,
  Timer,
} from "lucide-react";
import { apiMutate } from "@/lib/client/api";
import {
  DEFAULT_COUNTDOWN_MS,
  clearFocusSession,
  computeElapsedMs,
  computeRemainingMs,
  createFocusSession,
  formatDurationMs,
  getFocusSessionStorageKey,
  isCountdownComplete,
  pauseFocusSession,
  readFocusSession,
  resetFocusSession,
  resumeFocusSession,
  writeFocusSession,
  type ActiveFocusSession,
  type FocusMode,
} from "@/lib/focus/session";
import { cn } from "@/lib/utils";
import { Button, StatusBanner } from "@/components/ui/primitives";

export function FocusModeView({
  userId,
  todayLocal,
  topThreeTasks,
  nextScheduledLabel,
}: {
  userId: string;
  todayLocal: string;
  topThreeTasks: Array<{
    id: string;
    title: string;
    priority: string;
    status: string;
    category: string;
  }>;
  nextScheduledLabel: string | null;
}) {
  const router = useRouter();
  const sectionRef = useRef<HTMLElement | null>(null);
  const [session, setSession] = useState<ActiveFocusSession | null>(() =>
    readFocusSession(userId)
  );
  // Display-only repaint tick — elapsed time is always derived from timestamps.
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [announcement, setAnnouncement] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [modeDraft, setModeDraft] = useState<FocusMode>("countdown");
  const [durationMins, setDurationMins] = useState(25);

  const isRunning = session?.status === "running";

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    sectionRef.current?.focus({ preventScroll: true });
    const storageKey = getFocusSessionStorageKey(userId);
    const onStorage = (e: StorageEvent) => {
      if (e.key === storageKey) {
        setSession(readFocusSession(userId));
        setNowMs(Date.now());
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        setSession(readFocusSession(userId));
        setNowMs(Date.now());
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        router.push("/dashboard");
      }
    };
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [userId, router]);

  function commitSession(next: ActiveFocusSession | null, msg: string) {
    setSession(next);
    setNowMs(Date.now());
    setAnnouncement(msg);
    if (next) {
      writeFocusSession(next);
    } else {
      clearFocusSession(userId);
    }
  }

  const activeTask =
    topThreeTasks.find((t) => t.id === session?.taskId) ??
    topThreeTasks.find((t) => t.status !== "completed") ??
    topThreeTasks[0] ??
    null;

  function startForTask(task: { id: string; title: string } | null) {
    const next = createFocusSession({
      ownerUserId: userId,
      taskId: task?.id ?? null,
      title: task?.title ?? "Deep Focus Block",
      mode: modeDraft,
      targetDurationMs:
        modeDraft === "countdown"
          ? Math.max(1, durationMins) * 60_000
          : DEFAULT_COUNTDOWN_MS,
      nowMs: Date.now(),
      autoStart: true,
    });
    commitSession(next, `Focus timer started for ${next.title}.`);
  }

  function handlePauseResume() {
    if (!session) {
      startForTask(activeTask);
      return;
    }
    if (session.status === "running") {
      commitSession(pauseFocusSession(session, Date.now()), "Focus timer paused.");
    } else {
      commitSession(resumeFocusSession(session, Date.now()), "Focus timer resumed.");
    }
  }

  function handleReset() {
    if (!session) return;
    commitSession(resetFocusSession(session, Date.now()), "Focus timer reset.");
  }

  function handleClear() {
    commitSession(null, "Focus session cleared.");
  }

  async function toggleTaskComplete(task: {
    id: string;
    title: string;
    status: string;
  }) {
    const done = task.status === "completed";
    setBusyTaskId(task.id);
    setError(null);
    try {
      const res = await apiMutate(`/api/tasks/${task.id}`, {
        method: "PATCH",
        body: { status: done ? "todo" : "completed" },
      });
      if (!res.ok) {
        setError(res.error ?? "Could not update task status.");
        return;
      }
      setAnnouncement(`${task.title} marked ${done ? "open" : "completed"}.`);
      router.refresh();
    } finally {
      setBusyTaskId(null);
    }
  }

  const displayMs = session
    ? session.mode === "countdown"
      ? computeRemainingMs(session, nowMs)
      : computeElapsedMs(session, nowMs)
    : modeDraft === "countdown"
      ? Math.max(1, durationMins) * 60_000
      : 0;
  const elapsedMs = session ? computeElapsedMs(session, nowMs) : 0;
  const finished = session ? isCountdownComplete(session, nowMs) : false;

  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          router.push("/dashboard");
        }
      }}
      aria-label="Focus Mode"
      className="mx-auto w-full max-w-2xl space-y-5 py-2 focus:outline-none"
    >
      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-wide text-[var(--text-muted)]">
            Focus Mode · {todayLocal}
          </p>
          <h1 className="text-2xl font-extrabold tracking-tight">
            {session?.title ?? activeTask?.title ?? "Calm Deep Work"}
          </h1>
          {nextScheduledLabel ? (
            <p className="text-xs font-semibold text-[var(--text-secondary)]">
              Next scheduled: {nextScheduledLabel}
            </p>
          ) : null}
        </div>
        <Link
          href="/dashboard"
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-card)] px-4 text-xs font-extrabold shadow-[2px_2px_0_var(--shadow-ink)] hover:bg-[#FDFD96] hover:text-[#111111]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Exit Focus (Esc)
        </Link>
      </div>

      {error ? <StatusBanner tone="error" message={error} /> : null}
      {finished ? (
        <StatusBanner
          tone="success"
          message="Focus countdown complete! Take a short breather or pick your next Top 3 priority."
        />
      ) : null}

      {/* Timestamp-based Focus Clock */}
      <div className="rounded-[28px] border-2 border-[#111111] bg-[#FDFD96] p-6 sm:p-8 text-center text-[#111111] shadow-[5px_5px_0_#111111] space-y-5">
        <div className="flex flex-wrap items-center justify-center gap-2">
          {(["countdown", "stopwatch"] as const).map((m) => (
            <button
              key={m}
              type="button"
              disabled={Boolean(session && session.status === "running")}
              aria-pressed={(session?.mode ?? modeDraft) === m}
              onClick={() => setModeDraft(m)}
              className={cn(
                "min-h-[34px] rounded-full border-2 border-[#111111] px-3 text-xs font-extrabold cursor-pointer disabled:opacity-50",
                (session?.mode ?? modeDraft) === m
                  ? "bg-[#111111] text-[#F4D738]"
                  : "bg-[#FFFDF7] text-[#111111]"
              )}
            >
              {m === "countdown" ? "Countdown" : "Stopwatch"}
            </button>
          ))}
          {!session && modeDraft === "countdown" ? (
            <div className="inline-flex items-center gap-1 ml-1">
              {[15, 25, 45, 60].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  aria-pressed={durationMins === mins}
                  onClick={() => setDurationMins(mins)}
                  className={cn(
                    "min-h-[34px] rounded-full border border-[#111111] px-2.5 text-xs font-bold cursor-pointer",
                    durationMins === mins ? "bg-[#F4D738]" : "bg-[#FFFDF7]"
                  )}
                >
                  {mins}m
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-center gap-2">
          <Timer className="h-7 w-7" aria-hidden="true" />
          <p
            aria-label="Focus timer display"
            className="text-5xl sm:text-7xl font-black tracking-tight tabular-nums"
          >
            {formatDurationMs(displayMs)}
          </p>
        </div>

        <p className="text-xs font-bold opacity-80 tabular-nums">
          {session
            ? `${isRunning ? "Running" : "Paused"} · Elapsed ${formatDurationMs(elapsedMs)} · Persists locally across refreshes & tabs`
            : "Ready when you are · Stored locally (no per-second server writes)"}
        </p>

        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <Button type="button" variant="dark" size="lg" onClick={handlePauseResume}>
            {isRunning ? (
              <>
                <Pause className="h-4 w-4" aria-hidden="true" /> Pause
              </>
            ) : (
              <>
                <Play className="h-4 w-4" aria-hidden="true" />{" "}
                {session ? "Resume" : "Start Focus"}
              </>
            )}
          </Button>
          {session ? (
            <>
              <Button type="button" variant="secondary" size="md" onClick={handleReset}>
                <RotateCcw className="h-4 w-4" aria-hidden="true" /> Reset
              </Button>
              <Button type="button" variant="outline" size="md" onClick={handleClear}>
                End Session
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {/* Daily Top 3 Selector */}
      <div className="rounded-[22px] border-2 border-[var(--border-ink)] bg-[var(--surface-card)] p-4 sm:p-5 shadow-[3px_3px_0_var(--shadow-ink)] space-y-3">
        <h2 className="text-base font-extrabold">Daily Top 3</h2>
        {topThreeTasks.length > 0 ? (
          <ul className="space-y-2">
            {topThreeTasks.map((t) => {
              const done = t.status === "completed";
              const isCurrent = session?.taskId === t.id;
              return (
                <li
                  key={t.id}
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 px-3.5 py-2.5",
                    isCurrent
                      ? "border-[#111111] bg-[#BAFCA2] text-[#111111]"
                      : "border-[var(--border-ink)] bg-[var(--surface-elevated)]"
                  )}
                >
                  <button
                    type="button"
                    disabled={busyTaskId === t.id}
                    aria-pressed={done}
                    aria-label={`${done ? "Reopen" : "Complete"} ${t.title}`}
                    onClick={() => toggleTaskComplete(t)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
                  >
                    {done ? (
                      <CheckCircle2 className="h-5 w-5 shrink-0 fill-[#BAFCA2] text-[#111111]" aria-hidden="true" />
                    ) : (
                      <Circle className="h-5 w-5 shrink-0" aria-hidden="true" />
                    )}
                    <span className={cn("truncate text-sm font-bold", done && "line-through opacity-60")}>
                      {t.title}
                    </span>
                  </button>
                  <Button
                    type="button"
                    size="sm"
                    variant={isCurrent ? "dark" : "secondary"}
                    onClick={() => startForTask(t)}
                  >
                    {isCurrent && isRunning ? "Focusing" : "Focus"}
                  </Button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-xs font-semibold text-[var(--text-muted)]">
            No Daily Top 3 tasks selected yet.{" "}
            <Link href="/tasks" className="underline font-extrabold">
              Add a task →
            </Link>
          </p>
        )}
      </div>
    </section>
  );
}
