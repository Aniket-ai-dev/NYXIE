import { beforeEach, describe, expect, it } from "vitest";
import {
  clearAllFocusSessions,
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
} from "@/lib/focus/session";

describe("Phase 1B ActiveFocusSession timestamp timer", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("computes accurate elapsed time across pause, sleep, and tab recovery without mutating every second", () => {
    const start = 1_700_000_000_000;
    const s1 = createFocusSession({
      ownerUserId: "user-1",
      taskId: "task-1",
      title: "Deep work",
      mode: "countdown",
      targetDurationMs: 25 * 60_000,
      nowMs: start,
    });
    expect(computeElapsedMs(s1, start + 10 * 60_000)).toBe(10 * 60_000);
    expect(computeRemainingMs(s1, start + 10 * 60_000)).toBe(15 * 60_000);
    expect(formatDurationMs(15 * 60_000)).toBe("15:00");

    // Simulate laptop sleep of 12 minutes while running, then pause
    const paused = pauseFocusSession(s1, start + 12 * 60_000);
    expect(paused.status).toBe("paused");
    expect(paused.accumulatedMs).toBe(12 * 60_000);
    expect(paused.startedAtMs).toBeNull();
    // Stays flat while paused even hours later
    expect(computeElapsedMs(paused, start + 120 * 60_000)).toBe(12 * 60_000);

    // Resume and finish countdown
    const resumed = resumeFocusSession(paused, start + 30 * 60_000);
    expect(computeElapsedMs(resumed, start + 43 * 60_000)).toBe(25 * 60_000);
    expect(isCountdownComplete(resumed, start + 43 * 60_000)).toBe(true);
    expect(computeRemainingMs(resumed, start + 50 * 60_000)).toBe(0);

    // Reset clears accumulatedMs cleanly
    const reset = resetFocusSession(resumed, start + 51 * 60_000);
    expect(reset.accumulatedMs).toBe(0);
    expect(reset.status).toBe("paused");
  });

  it("isolates storage per userId, persists across reloads, and clears cleanly on logout", () => {
    const sA = createFocusSession({
      ownerUserId: "user-A",
      taskId: null,
      title: "Focus A",
      mode: "stopwatch",
      nowMs: 1_000,
    });
    const sB = createFocusSession({
      ownerUserId: "user-B",
      taskId: null,
      title: "Focus B",
      mode: "stopwatch",
      nowMs: 2_000,
    });

    writeFocusSession(sA);
    writeFocusSession(sB);

    expect(window.localStorage.getItem(getFocusSessionStorageKey("user-A"))).toBeTruthy();
    expect(readFocusSession("user-A")?.title).toBe("Focus A");
    expect(readFocusSession("user-B")?.title).toBe("Focus B");

    // Tampered ownerUserId rejected
    window.localStorage.setItem(
      getFocusSessionStorageKey("user-A"),
      JSON.stringify({ ...sA, ownerUserId: "user-B" })
    );
    expect(readFocusSession("user-A")).toBeNull();

    clearAllFocusSessions();
    expect(readFocusSession("user-B")).toBeNull();
    expect(window.localStorage.length).toBe(0);
  });
});
