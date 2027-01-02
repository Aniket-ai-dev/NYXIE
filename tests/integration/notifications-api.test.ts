// @vitest-environment node
import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearRateLimitBuckets } from "@/lib/security/rate-limit";
import {
  getHarnessCollection,
  resetHarnessState,
} from "@/services/database/harness";
import {
  enqueueNotificationJob,
  getNotificationPreferences,
  saveNotificationPreferences,
} from "@/modules/notifications/scheduler";
import type { NotificationJobRow } from "@/modules/notifications/types";

const mockGetAuth = vi.fn();
vi.mock("@/services/auth/session", () => ({
  getAuthenticatedUser: () => mockGetAuth(),
  LOCAL_SESSION_COOKIE: "lifeos_local_session",
}));

const mockSendNotification = vi.hoisted(() => vi.fn());

import { setPushTransportForTest } from "@/modules/notifications/push";

vi.mock("node:dns/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:dns/promises")>();
  return {
    ...actual,
    lookup: vi.fn(async (hostname: string) => {
      if (hostname === "fcm.googleapis.com") {
        return [{ address: "142.250.190.46", family: 4 }];
      }
      return actual.lookup(hostname, { all: true });
    }),
  };
});

import { POST as cronDispatchRoute } from "@/app/api/cron/notifications/route";
import { GET as getInboxRoute } from "@/app/api/notifications/route";
import { PATCH as patchNotifRoute } from "@/app/api/notifications/[id]/route";
import {
  DELETE as deletePushSubRoute,
  GET as getPushSubRoute,
  POST as postPushSubRoute,
} from "@/app/api/push/subscribe/route";
import { POST as postPushTestRoute } from "@/app/api/push/test/route";

function generateVapidPair() {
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

function generateSubKeys() {
  const ecdh = crypto.createECDH("prime256v1");
  ecdh.generateKeys();
  let pub = ecdh.getPublicKey();
  if (pub.length < 65) pub = Buffer.concat([Buffer.alloc(65 - pub.length), pub]);
  return {
    p256dh: pub.toString("base64url"),
    auth: crypto.randomBytes(16).toString("base64url"),
  };
}

describe("Notifications, Push Subscriptions, Test Push & Cron API integration", () => {
  const userA = {
    id: "aaaa7777-7777-4777-8777-777777777777",
    email: "a@test.com",
    emailVerified: true,
  };
  const userB = {
    id: "bbbb8888-8888-4888-8888-888888888888",
    email: "b@test.com",
    emailVerified: true,
  };

  beforeEach(() => {
    resetHarnessState();
    clearRateLimitBuckets();
    mockGetAuth.mockReset();
    mockSendNotification.mockReset();
    setPushTransportForTest(mockSendNotification);
    vi.stubEnv("CRON_SECRET", "test-cron-secret");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rejects unauthorized cron triggers and dispatches due jobs with valid secret", async () => {
    await saveNotificationPreferences(userA.id, {
      push_enabled: false,
      in_app_enabled: true,
      quiet_hours_enabled: false,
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

    await enqueueNotificationJob({
      userId: userA.id,
      category: "routine",
      title: "Morning Stretch",
      scheduledForUtc: "2020-01-01T00:00:00.000Z",
      dedupeKey: "routine:morning:1",
    });

    const unauth = await cronDispatchRoute(
      new NextRequest("http://localhost:3000/api/cron/notifications", {
        method: "POST",
      })
    );
    expect(unauth.status).toBe(401);

    const wrongSecret = await cronDispatchRoute(
      new NextRequest("http://localhost:3000/api/cron/notifications", {
        method: "POST",
        headers: { "x-cron-secret": "wrong-secret" },
      })
    );
    expect(wrongSecret.status).toBe(401);

    const ok = await cronDispatchRoute(
      new NextRequest("http://localhost:3000/api/cron/notifications", {
        method: "POST",
        headers: { "x-cron-secret": "test-cron-secret" },
      })
    );
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { processed: number; sentCount: number };
    expect(body.processed).toBe(1);
    expect(body.sentCount).toBe(1);

    // Second run does not re-dispatch already sent jobs
    const duplicateRun = await cronDispatchRoute(
      new NextRequest("http://localhost:3000/api/cron/notifications", {
        method: "POST",
        headers: { "x-cron-secret": "test-cron-secret" },
      })
    );
    expect(((await duplicateRun.json()) as { processed: number }).processed).toBe(
      0
    );

    // User A sees notification; User B does not and gets 404 on PATCH
    mockGetAuth.mockResolvedValue(userA);
    const inboxA = await getInboxRoute(
      new NextRequest("http://localhost:3000/api/notifications")
    );
    const listA = ((await inboxA.json()) as { notifications: Array<{ id: string }> })
      .notifications;
    expect(listA).toHaveLength(1);

    mockGetAuth.mockResolvedValue(userB);
    const patchB = await patchNotifRoute(
      new NextRequest(`http://localhost:3000/api/notifications/${listA[0]!.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "mark_read" }),
      }),
      { params: Promise.resolve({ id: listA[0]!.id }) }
    );
    expect(patchB.status).toBe(404);
  });

  it("supports idempotent subscribe, status masking, validation, and unsubscribe", async () => {
    const pair = generateVapidPair();
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", pair.publicKey);
    vi.stubEnv("VAPID_PRIVATE_KEY", pair.privateKey);
    vi.stubEnv("VAPID_SUBJECT", "mailto:ops@nyxie.app");

    const unauth = await getPushSubRoute(
      new NextRequest("http://localhost:3000/api/push/subscribe")
    );
    expect(unauth.status).toBe(401);

    mockGetAuth.mockResolvedValue(userA);
    const keys = generateSubKeys();
    const endpoint = "https://fcm.googleapis.com/fcm/send/device-123";

    // Rejects non-HTTPS endpoint
    const badProto = await postPushSubRoute(
      new NextRequest("http://localhost:3000/api/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          endpoint: "http://insecure.example/push",
          keys,
        }),
      })
    );
    expect(badProto.status).toBe(422);

    // Rejects malformed key lengths
    const badKeys = await postPushSubRoute(
      new NextRequest("http://localhost:3000/api/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          endpoint,
          keys: { p256dh: "too-short-key", auth: "short" },
        }),
      })
    );
    expect(badKeys.status).toBe(422);

    // Valid subscribe auto-enables push_enabled
    const sub1 = await postPushSubRoute(
      new NextRequest("http://localhost:3000/api/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ endpoint, keys, userAgent: "Chrome Android" }),
      })
    );
    expect(sub1.status).toBe(201);
    const sub1Json = (await sub1.json()) as {
      pushEnabled: boolean;
      activeSubscriptionCount: number;
      subscription: Record<string, unknown>;
    };
    expect(sub1Json.pushEnabled).toBe(true);
    expect(sub1Json.activeSubscriptionCount).toBe(1);
    expect(sub1Json.subscription.endpoint_host).toBe("fcm.googleapis.com");
    expect(sub1Json.subscription.endpoint).toBeUndefined();
    expect(sub1Json.subscription.p256dh).toBeUndefined();
    expect(sub1Json.subscription.auth).toBeUndefined();

    // Idempotent duplicate subscribe keeps count at 1
    const sub2 = await postPushSubRoute(
      new NextRequest("http://localhost:3000/api/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ endpoint, keys }),
      })
    );
    expect(sub2.status).toBe(201);
    expect(
      ((await sub2.json()) as { activeSubscriptionCount: number })
        .activeSubscriptionCount
    ).toBe(1);

    // Status GET returns masked hashes and VAPID validity
    const statusRes = await getPushSubRoute(
      new NextRequest("http://localhost:3000/api/push/subscribe")
    );
    expect(statusRes.status).toBe(200);
    const statusJson = (await statusRes.json()) as {
      vapidConfigured: boolean;
      vapidKeyPairValid: boolean;
      pushEnabled: boolean;
      activeSubscriptionCount: number;
      subscriptions: Array<{ endpoint_hash: string; endpoint?: string }>;
    };
    expect(statusJson.vapidConfigured).toBe(true);
    expect(statusJson.vapidKeyPairValid).toBe(true);
    expect(statusJson.pushEnabled).toBe(true);
    expect(statusJson.activeSubscriptionCount).toBe(1);
    expect(statusJson.subscriptions[0]?.endpoint_hash).toHaveLength(64);
    expect(statusJson.subscriptions[0]?.endpoint).toBeUndefined();

    // Unsubscribe deactivates cleanly
    const delRes = await deletePushSubRoute(
      new NextRequest("http://localhost:3000/api/push/subscribe", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ endpoint }),
      })
    );
    expect(delRes.status).toBe(200);
    expect(
      ((await delRes.json()) as {
        unsubscribed: boolean;
        activeSubscriptionCount: number;
      })
    ).toMatchObject({ unsubscribed: true, activeSubscriptionCount: 0 });
  });

  it("handles test push auth, missing VAPID, missing sub, delivery, 410 cleanup, and rate limiting", async () => {
    const unauth = await postPushTestRoute(
      new NextRequest("http://localhost:3000/api/push/test", { method: "POST" })
    );
    expect(unauth.status).toBe(401);

    mockGetAuth.mockResolvedValue(userA);
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "");
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    const noVapid = await postPushTestRoute(
      new NextRequest("http://localhost:3000/api/push/test", { method: "POST" })
    );
    expect(noVapid.status).toBe(503);

    const pair = generateVapidPair();
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", pair.publicKey);
    vi.stubEnv("VAPID_PRIVATE_KEY", pair.privateKey);
    vi.stubEnv("VAPID_SUBJECT", "mailto:ops@nyxie.app");

    const noSub = await postPushTestRoute(
      new NextRequest("http://localhost:3000/api/push/test", { method: "POST" })
    );
    expect(noSub.status).toBe(400);

    const keys = generateSubKeys();
    const endpoint = "https://fcm.googleapis.com/fcm/send/test-device";
    await postPushSubRoute(
      new NextRequest("http://localhost:3000/api/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ endpoint, keys }),
      })
    );

    // 200 delivery
    mockSendNotification.mockResolvedValueOnce({ statusCode: 201, body: "" });
    const okTest = await postPushTestRoute(
      new NextRequest("http://localhost:3000/api/push/test", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: "/notifications" }),
      })
    );
    expect(okTest.status).toBe(200);
    expect(((await okTest.json()) as { deliveredCount: number }).deliveredCount).toBe(
      1
    );

    // 502 with 410 removes expired subscription
    mockSendNotification.mockRejectedValueOnce(
      Object.assign(new Error("Gone"), { statusCode: 410 })
    );
    const expiredTest = await postPushTestRoute(
      new NextRequest("http://localhost:3000/api/push/test", { method: "POST" })
    );
    expect(expiredTest.status).toBe(502);
    expect(((await expiredTest.json()) as { expiredCount: number }).expiredCount).toBe(
      1
    );

    // 5th authenticated call is still allowed (400 because expired sub was removed)
    const fifthCall = await postPushTestRoute(
      new NextRequest("http://localhost:3000/api/push/test", { method: "POST" })
    );
    expect(fifthCall.status).toBe(400);

    // 6th authenticated call within 60s hits 429 rate limit
    const hitLimit = await postPushTestRoute(
      new NextRequest("http://localhost:3000/api/push/test", { method: "POST" })
    );
    expect(hitLimit.status).toBe(429);
  });

  it("retries transient push failures and records last_error instead of silently marking sent", async () => {
    const pair = generateVapidPair();
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", pair.publicKey);
    vi.stubEnv("VAPID_PRIVATE_KEY", pair.privateKey);
    vi.stubEnv("VAPID_SUBJECT", "mailto:ops@nyxie.app");

    mockGetAuth.mockResolvedValue(userA);
    await postPushSubRoute(
      new NextRequest("http://localhost:3000/api/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          endpoint: "https://fcm.googleapis.com/fcm/send/retry-device",
          keys: generateSubKeys(),
        }),
      })
    );

    const basePrefs = await getNotificationPreferences(userA.id);
    await saveNotificationPreferences(userA.id, {
      push_enabled: true,
      in_app_enabled: basePrefs.in_app_enabled,
      quiet_hours_enabled: false,
      quiet_start_local: basePrefs.quiet_start_local,
      quiet_end_local: basePrefs.quiet_end_local,
      timezone: basePrefs.timezone,
      daily_summary_enabled: basePrefs.daily_summary_enabled,
      daily_summary_time_local: basePrefs.daily_summary_time_local,
      category_settings: basePrefs.category_settings,
    });
    await enqueueNotificationJob({
      userId: userA.id,
      category: "task",
      title: "Retry Test",
      scheduledForUtc: "2020-01-01T00:00:00.000Z",
      dedupeKey: "task:retry:1",
    });

    mockSendNotification.mockRejectedValueOnce(new Error("Temporary network error"));
    const firstCron = await cronDispatchRoute(
      new NextRequest("http://localhost:3000/api/cron/notifications", {
        method: "POST",
        headers: { "x-cron-secret": "test-cron-secret" },
      })
    );
    expect(firstCron.status).toBe(200);
    const firstJson = (await firstCron.json()) as {
      sentCount: number;
      retriedCount: number;
      pushFailedCount: number;
    };
    expect(firstJson.sentCount).toBe(0);
    expect(firstJson.retriedCount).toBe(1);
    expect(firstJson.pushFailedCount).toBe(1);

    const [job] = getHarnessCollection<NotificationJobRow>(
      "notification_jobs",
      userA.id
    );
    expect(job?.status).toBe("pending");
    expect(job?.attempts).toBe(1);
    expect(job?.last_error).toContain("Temporary network error");
  });
});
