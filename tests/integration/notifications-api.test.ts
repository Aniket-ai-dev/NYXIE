// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetHarnessState } from "@/services/database/harness";
import {
  enqueueNotificationJob,
  saveNotificationPreferences,
} from "@/modules/notifications/scheduler";

const mockGetAuth = vi.fn();
vi.mock("@/services/auth/session", () => ({
  getAuthenticatedUser: () => mockGetAuth(),
  LOCAL_SESSION_COOKIE: "lifeos_local_session",
}));

import { POST as cronDispatchRoute } from "@/app/api/cron/notifications/route";
import { GET as getInboxRoute } from "@/app/api/notifications/route";
import { PATCH as patchNotifRoute } from "@/app/api/notifications/[id]/route";

describe("Notifications & Cron API integration", () => {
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
    mockGetAuth.mockReset();
    process.env.CRON_SECRET = "test-cron-secret";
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

    const ok = await cronDispatchRoute(
      new NextRequest("http://localhost:3000/api/cron/notifications", {
        method: "POST",
        headers: { "x-cron-secret": "test-cron-secret" },
      })
    );
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { processed: number };
    expect(body.processed).toBe(1);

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
});
