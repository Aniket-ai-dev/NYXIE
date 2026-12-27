import { beforeEach, describe, expect, it } from "vitest";
import { resetHarnessState } from "@/services/database/harness";
import {
  computeNextQuietExitUtc,
  dispatchDueNotificationJobs,
  enqueueNotificationJob,
  isLocalTimeInQuietWindow,
  listNotificationHistory,
  saveNotificationPreferences,
  updateNotificationHistoryItem,
} from "@/modules/notifications/scheduler";
import { getHarnessCollection } from "@/services/database/harness";
import type { NotificationJobRow } from "@/modules/notifications/types";

describe("Notifications scheduler, quiet hours, and deduplication", () => {
  const userId = "44444444-4444-4444-8444-444444444444";

  beforeEach(() => {
    resetHarnessState();
  });

  it("detects overnight quiet windows and defers dispatch until quiet exit UTC", async () => {
    expect(isLocalTimeInQuietWindow("23:15", "22:30", "07:00")).toBe(true);
    expect(isLocalTimeInQuietWindow("05:45", "22:30", "07:00")).toBe(true);
    expect(isLocalTimeInQuietWindow("12:00", "22:30", "07:00")).toBe(false);

    // 2026-12-26T18:00:00Z is 23:30 IST (Asia/Kolkata, UTC+05:30)
    const lateNightUtc = new Date("2026-12-26T18:00:00.000Z");
    const prefs = await saveNotificationPreferences(userId, {
      push_enabled: false,
      in_app_enabled: true,
      quiet_hours_enabled: true,
      quiet_start_local: "22:30",
      quiet_end_local: "07:00",
      timezone: "Asia/Kolkata",
      daily_summary_enabled: true,
      daily_summary_time_local: "08:00",
      category_settings: {
        routine: true,
        task: true,
        deadline: true,
        bill: true,
        budget_alert: true,
        grocery: true,
        meal: true,
        water: true,
        habit: true,
        goal: true,
        ai_insight: false,
        daily_summary: true,
      },
    });

    const quietExit = computeNextQuietExitUtc(lateNightUtc, prefs);
    // 2026-12-27 07:00 IST == 2026-12-27T01:30:00.000Z
    expect(quietExit).toBe("2026-12-27T01:30:00.000Z");

    await enqueueNotificationJob({
      userId,
      category: "task",
      title: "Late Task Ping",
      scheduledForUtc: "2026-12-26T17:55:00.000Z",
      dedupeKey: "task-ping-1",
    });

    const deferredRun = await dispatchDueNotificationJobs(lateNightUtc);
    expect(deferredRun.deferredCount).toBe(1);
    expect(deferredRun.sentCount).toBe(0);
    expect(await listNotificationHistory(userId)).toHaveLength(0);

    // After quiet hours exit (07:05 IST = 01:35 UTC)
    const morningRun = await dispatchDueNotificationJobs(
      new Date("2026-12-27T01:35:00.000Z")
    );
    expect(morningRun.sentCount).toBe(1);
    expect(await listNotificationHistory(userId)).toHaveLength(1);
  });

  it("prevents duplicate jobs and inbox history entries via dedupeKey", async () => {
    const first = await enqueueNotificationJob({
      userId,
      category: "bill",
      title: "Internet Bill Due",
      scheduledForUtc: "2026-12-26T04:00:00.000Z",
      dedupeKey: "bill:internet:2026-12",
    });
    const second = await enqueueNotificationJob({
      userId,
      category: "bill",
      title: "Internet Bill Due",
      scheduledForUtc: "2026-12-26T04:00:00.000Z",
      dedupeKey: "bill:internet:2026-12",
    });

    expect(first.deduplicated).toBe(false);
    expect(second.deduplicated).toBe(true);

    // 10:00 IST (outside default quiet hours)
    await dispatchDueNotificationJobs(new Date("2026-12-26T04:30:00.000Z"));
    const history = await listNotificationHistory(userId);
    expect(history).toHaveLength(1);
  });

  it("handles read/unread state and snooze re-queuing", async () => {
    await enqueueNotificationJob({
      userId,
      category: "water",
      title: "Hydration check",
      scheduledForUtc: "2026-12-26T04:00:00.000Z",
      dedupeKey: "water:1",
    });
    await dispatchDueNotificationJobs(new Date("2026-12-26T04:30:00.000Z"));

    const [notif] = await listNotificationHistory(userId);
    expect(notif.is_read).toBe(false);

    const markedRead = await updateNotificationHistoryItem(
      userId,
      notif.id,
      "mark_read"
    );
    expect(markedRead.is_read).toBe(true);

    await updateNotificationHistoryItem(userId, notif.id, "snooze", 15);
    const jobs = getHarnessCollection<NotificationJobRow>(
      "notification_jobs",
      userId
    );
    expect(jobs.some((j) => j.dedupe_key.startsWith(`snooze:${notif.id}`))).toBe(
      true
    );
  });
});
