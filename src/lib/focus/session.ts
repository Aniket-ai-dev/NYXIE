export type FocusMode = "stopwatch" | "countdown";
export type FocusStatus = "running" | "paused";

export interface ActiveFocusSession {
  ownerUserId: string;
  taskId: string | null;
  title: string;
  mode: FocusMode;
  targetDurationMs: number;
  status: FocusStatus;
  startedAtMs: number | null;
  accumulatedMs: number;
  updatedAtMs: number;
}

export const FOCUS_STORAGE_PREFIX = "nyxie_focus_session:";
export const DEFAULT_COUNTDOWN_MS = 25 * 60_000;

export function getFocusSessionStorageKey(userId: string): string {
  return `${FOCUS_STORAGE_PREFIX}${userId}`;
}

export function computeElapsedMs(
  session: Pick<ActiveFocusSession, "status" | "startedAtMs" | "accumulatedMs">,
  nowMs: number = Date.now()
): number {
  const base = Math.max(0, session.accumulatedMs);
  if (session.status !== "running" || session.startedAtMs === null) {
    return base;
  }
  return base + Math.max(0, nowMs - session.startedAtMs);
}

export function computeRemainingMs(
  session: Pick<
    ActiveFocusSession,
    "mode" | "targetDurationMs" | "status" | "startedAtMs" | "accumulatedMs"
  >,
  nowMs: number = Date.now()
): number {
  if (session.mode !== "countdown") return 0;
  return Math.max(0, session.targetDurationMs - computeElapsedMs(session, nowMs));
}

export function isCountdownComplete(
  session: Pick<
    ActiveFocusSession,
    "mode" | "targetDurationMs" | "status" | "startedAtMs" | "accumulatedMs"
  >,
  nowMs: number = Date.now()
): boolean {
  return (
    session.mode === "countdown" &&
    session.targetDurationMs > 0 &&
    computeElapsedMs(session, nowMs) >= session.targetDurationMs
  );
}

export function formatDurationMs(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hours > 0
    ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
    : `${pad(minutes)}:${pad(seconds)}`;
}

export function createFocusSession(input: {
  ownerUserId: string;
  taskId: string | null;
  title: string;
  mode: FocusMode;
  targetDurationMs?: number;
  nowMs?: number;
  autoStart?: boolean;
}): ActiveFocusSession {
  const nowMs = input.nowMs ?? Date.now();
  const autoStart = input.autoStart ?? true;
  return {
    ownerUserId: input.ownerUserId,
    taskId: input.taskId,
    title: input.title.trim().slice(0, 140) || "Focused work",
    mode: input.mode,
    targetDurationMs:
      input.mode === "countdown"
        ? Math.max(60_000, input.targetDurationMs ?? DEFAULT_COUNTDOWN_MS)
        : 0,
    status: autoStart ? "running" : "paused",
    startedAtMs: autoStart ? nowMs : null,
    accumulatedMs: 0,
    updatedAtMs: nowMs,
  };
}

export function pauseFocusSession(
  session: ActiveFocusSession,
  nowMs: number = Date.now()
): ActiveFocusSession {
  if (session.status === "paused") return session;
  return {
    ...session,
    status: "paused",
    accumulatedMs: computeElapsedMs(session, nowMs),
    startedAtMs: null,
    updatedAtMs: nowMs,
  };
}

export function resumeFocusSession(
  session: ActiveFocusSession,
  nowMs: number = Date.now()
): ActiveFocusSession {
  if (session.status === "running") return session;
  return {
    ...session,
    status: "running",
    startedAtMs: nowMs,
    updatedAtMs: nowMs,
  };
}

export function resetFocusSession(
  session: ActiveFocusSession,
  nowMs: number = Date.now()
): ActiveFocusSession {
  return {
    ...session,
    status: "paused",
    startedAtMs: null,
    accumulatedMs: 0,
    updatedAtMs: nowMs,
  };
}

export function isValidFocusSession(
  raw: unknown,
  expectedUserId: string
): raw is ActiveFocusSession {
  if (!raw || typeof raw !== "object") return false;
  const s = raw as Record<string, unknown>;
  return (
    s.ownerUserId === expectedUserId &&
    (s.taskId === null || typeof s.taskId === "string") &&
    typeof s.title === "string" &&
    (s.mode === "stopwatch" || s.mode === "countdown") &&
    typeof s.targetDurationMs === "number" &&
    Number.isFinite(s.targetDurationMs) &&
    s.targetDurationMs >= 0 &&
    (s.status === "running" || s.status === "paused") &&
    (s.startedAtMs === null ||
      (typeof s.startedAtMs === "number" && Number.isFinite(s.startedAtMs))) &&
    typeof s.accumulatedMs === "number" &&
    Number.isFinite(s.accumulatedMs) &&
    s.accumulatedMs >= 0 &&
    typeof s.updatedAtMs === "number" &&
    Number.isFinite(s.updatedAtMs)
  );
}

export function readFocusSession(userId: string): ActiveFocusSession | null {
  if (typeof window === "undefined" || !userId || userId === "guest") {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(getFocusSessionStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return isValidFocusSession(parsed, userId) ? parsed : null;
  } catch {
    return null;
  }
}

export function writeFocusSession(session: ActiveFocusSession): void {
  if (typeof window === "undefined" || !session.ownerUserId) return;
  try {
    window.localStorage.setItem(
      getFocusSessionStorageKey(session.ownerUserId),
      JSON.stringify(session)
    );
  } catch {
    // Ignore quota or restricted storage environments cleanly
  }
}

export function clearFocusSession(userId: string): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    window.localStorage.removeItem(getFocusSessionStorageKey(userId));
  } catch {
    // Ignore restricted storage
  }
}

export function clearAllFocusSessions(): void {
  if (typeof window === "undefined") return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(FOCUS_STORAGE_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // Ignore restricted storage
  }
}
