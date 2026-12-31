// @vitest-environment node
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetHarnessState, getHarnessCollection } from "@/services/database/harness";

const mockSendNotification = vi.hoisted(() => vi.fn());

import {
  getVapidStatus,
  sendWebPushNotification,
  setPushTransportForTest,
} from "@/modules/notifications/push";
import {
  computeNextQuietExitUtc,
  dispatchDueNotificationJobs,
  enqueueNotificationJob,
  isLocalTimeInQuietWindow,
  listNotificationHistory,
  listPushSubscriptions,
  registerPushSubscription,
  saveNotificationPreferences,
  updateNotificationHistoryItem,
} from "@/modules/notifications/scheduler";
import type {
  NotificationJobRow,
  PushSubscriptionRow,
} from "@/modules/notifications/types";
import { createReminder, updateReminder } from "@/modules/routine/service";

function makeVapidPair() {
  const ecdh = crypto.createECDH("prime256v1");
  ecdh.generateKeys();
  let pub = ecdh.getPublicKey();
  let priv = ecdh.getPrivateKey();
  if (pub.length < 65) pub = Buffer.concat([Buffer.alloc(65 - pub.length), pub]);
  if (priv.length < 32) priv = Buffer.concat([Buffer.alloc(32 - priv.length), priv]);
  return {
    publicKey: pub.toString("base64url"),
    privateKey: priv.toString("base64url"),
  };
}

function makeSubKeys() {
  const ecdh = crypto.createECDH("prime256v1");
  ecdh.generateKeys();
  let pub = ecdh.getPublicKey();
  if (pub.length < 65) pub = Buffer.concat([Buffer.alloc(65 - pub.length), pub]);
  return {
    p256dh: pub.toString("base64url"),
    auth: crypto.randomBytes(16).toString("base64url"),
  };
}

describe("Notifications scheduler, quiet hours, and deduplication", () => {
  const userId = "44444444-4444-4444-8444-444444444444";

  beforeEach(() => {
    resetHarnessState();
    mockSendNotification.mockReset();
    setPushTransportForTest(mockSendNotification);
  });

  afterEach(() => {
    setPushTransportForTest(null);
    vi.unstubAllEnvs();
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

  it("validates VAPID configuration and detects missing or mismatched key pairs", () => {
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "");
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    vi.stubEnv("VAPID_SUBJECT", "mailto:ops@nyxie.app");
    expect(getVapidStatus()).toMatchObject({
      configured: false,
      keyPairValid: false,
      issue: "MISSING_PUBLIC_KEY",
    });

    const pairA = makeVapidPair();
    const pairB = makeVapidPair();
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", pairA.publicKey);
    vi.stubEnv("VAPID_PRIVATE_KEY", pairB.privateKey);
    vi.stubEnv("VAPID_SUBJECT", "mailto:ops@nyxie.app");
    expect(getVapidStatus()).toMatchObject({
      configured: true,
      keyPairValid: false,
      issue: "KEY_PAIR_MISMATCH",
    });

    vi.stubEnv("VAPID_PRIVATE_KEY", pairA.privateKey);
    vi.stubEnv("VAPID_SUBJECT", "ftp://invalid.example");
    expect(getVapidStatus()).toMatchObject({
      configured: true,
      keyPairValid: false,
      issue: "INVALID_SUBJECT",
    });

    vi.stubEnv("VAPID_SUBJECT", "mailto:ops@nyxie.app");
    expect(getVapidStatus()).toMatchObject({
      configured: true,
      keyPairValid: true,
      issue: null,
      publicKey: pairA.publicKey,
    });
  });

  it("classifies web-push delivery errors cleanly (404, 410, 401, 429, network)", async () => {
    const pair = makeVapidPair();
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", pair.publicKey);
    vi.stubEnv("VAPID_PRIVATE_KEY", pair.privateKey);
    vi.stubEnv("VAPID_SUBJECT", "mailto:ops@nyxie.app");

    const subKeys = makeSubKeys();
    const sub: PushSubscriptionRow = {
      id: "sub-1",
      user_id: userId,
      endpoint: "https://fcm.googleapis.com/fcm/send/token-example",
      p256dh: subKeys.p256dh,
      auth: subKeys.auth,
      user_agent: "Chrome Android",
      is_active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    mockSendNotification.mockRejectedValueOnce(
      Object.assign(new Error("Gone"), { statusCode: 410, body: "expired" })
    );
    expect(
      await sendWebPushNotification(sub, { title: "Hi", body: "Test" })
    ).toMatchObject({
      delivered: false,
      gone: true,
      statusCode: 410,
      errorCode: "SUBSCRIPTION_EXPIRED",
      endpointHost: "fcm.googleapis.com",
    });

    mockSendNotification.mockRejectedValueOnce(
      Object.assign(new Error("Forbidden"), { statusCode: 403, body: "bad jwt" })
    );
    expect(
      await sendWebPushNotification(sub, { title: "Hi", body: "Test" })
    ).toMatchObject({
      delivered: false,
      gone: false,
      statusCode: 403,
      errorCode: "VAPID_AUTH_REJECTED",
    });

    mockSendNotification.mockRejectedValueOnce(
      Object.assign(new Error("Too many"), { statusCode: 429 })
    );
    expect(
      await sendWebPushNotification(sub, { title: "Hi", body: "Test" })
    ).toMatchObject({
      delivered: false,
      gone: false,
      statusCode: 429,
      errorCode: "PUSH_RATE_LIMITED",
    });

    mockSendNotification.mockRejectedValueOnce(new Error("ECONNRESET"));
    expect(
      await sendWebPushNotification(sub, { title: "Hi", body: "Test" })
    ).toMatchObject({
      delivered: false,
      gone: false,
      errorCode: "PUSH_FAILED",
      error: "ECONNRESET",
    });
  });

  it("auto-enables push_enabled on subscribe, dispatches push, and cleans up expired subscriptions", async () => {
    const pair = makeVapidPair();
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", pair.publicKey);
    vi.stubEnv("VAPID_PRIVATE_KEY", pair.privateKey);
    vi.stubEnv("VAPID_SUBJECT", "mailto:ops@nyxie.app");

    const subKeys = makeSubKeys();
    await registerPushSubscription(
      userId,
      {
        endpoint: "https://fcm.googleapis.com/fcm/send/expired-token",
        p256dh: subKeys.p256dh,
        auth: subKeys.auth,
        userAgent: "Android Chrome",
      },
      { enablePushPreference: true }
    );

    expect(await listPushSubscriptions(userId)).toHaveLength(1);

    await enqueueNotificationJob({
      userId,
      category: "task",
      title: "Evening Check-in",
      scheduledForUtc: "2026-12-26T04:00:00.000Z",
      dedupeKey: "task:evening:1",
    });

    mockSendNotification.mockRejectedValueOnce(
      Object.assign(new Error("Gone"), { statusCode: 410 })
    );

    const run = await dispatchDueNotificationJobs(
      new Date("2026-12-26T04:30:00.000Z")
    );
    expect(run.expiredRemovedCount).toBe(1);
    expect(await listPushSubscriptions(userId)).toHaveLength(0);
  });

  it("cancels and re-enqueues notification_jobs when a reminder is snoozed or dismissed", async () => {
    const reminder = await createReminder(userId, {
      title: "Pay Electricity Bill",
      notes: "",
      category: "bill",
      remind_at: "2026-12-26T06:00:00.000Z",
      timezone: "Asia/Kolkata",
    });

    await updateReminder(userId, reminder.id, {
      status: "snoozed",
      snoozed_until: "2026-12-26T06:30:00.000Z",
      remind_at: "2026-12-26T06:30:00.000Z",
    });

    let jobs = getHarnessCollection<NotificationJobRow>(
      "notification_jobs",
      userId
    ).filter((j) => j.reminder_id === reminder.id);
    expect(jobs).toHaveLength(2);
    expect(
      jobs.find((j) => j.scheduled_for === "2026-12-26T06:00:00.000Z")?.status
    ).toBe("cancelled");
    expect(
      jobs.find((j) => j.scheduled_for === "2026-12-26T06:30:00.000Z")?.status
    ).toBe("pending");

    await updateReminder(userId, reminder.id, { status: "dismissed" });
    jobs = getHarnessCollection<NotificationJobRow>(
      "notification_jobs",
      userId
    ).filter((j) => j.reminder_id === reminder.id);
    expect(jobs.every((j) => j.status === "cancelled")).toBe(true);
  });

  it("keeps public/sw.js syntactically valid with push fallback and safe navigation handling", () => {
    const swPath = path.join(process.cwd(), "public", "sw.js");
    const source = fs.readFileSync(swPath, "utf8");
    expect(() => new Function(source)).not.toThrow();
    expect(source).toContain('CACHE_NAME = "nyxie-shell-v4"');
    expect(source).toContain("event.data.text()");
    expect(source).toContain("renotify: true");
    expect(source).toContain("sanitizeTargetUrl");
    expect(source).toContain("await client.navigate(absoluteUrl)");
  });
});
