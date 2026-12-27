// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetHarnessState } from "@/services/database/harness";

const mockGetAuth = vi.fn();
vi.mock("@/services/auth/session", () => ({
  getAuthenticatedUser: () => mockGetAuth(),
  LOCAL_SESSION_COOKIE: "lifeos_local_session",
}));

import { GET as getTasks, POST as postTask } from "@/app/api/tasks/route";
import { PATCH as patchTask } from "@/app/api/tasks/[id]/route";
import { POST as postRoutine } from "@/app/api/routines/route";
import { PATCH as patchRoutine } from "@/app/api/routines/[id]/route";

describe("Routines & Tasks API integration", () => {
  const userA = {
    id: "aaaa5555-5555-4555-8555-555555555555",
    email: "a@test.com",
    emailVerified: true,
  };
  const userB = {
    id: "bbbb6666-6666-4666-8666-666666666666",
    email: "b@test.com",
    emailVerified: true,
  };

  beforeEach(() => {
    resetHarnessState();
    mockGetAuth.mockReset();
  });

  it("supports task creation, snooze/reschedule, and tenant isolation", async () => {
    mockGetAuth.mockResolvedValue(userA);
    const res = await postTask(
      new NextRequest("http://localhost:3000/api/tasks", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": "task-1",
        },
        body: JSON.stringify({
          title: "Morning Review",
          priority: "high",
          timezone: "Asia/Kolkata",
          due_at: "2026-12-26T04:00:00.000Z",
        }),
      })
    );
    expect(res.status).toBe(201);
    const { task } = (await res.json()) as { task: { id: string } };

    // Snooze task
    const snoozeRes = await patchTask(
      new NextRequest(`http://localhost:3000/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          status: "snoozed",
          snoozed_until: "2026-12-26T05:00:00.000Z",
        }),
      }),
      { params: Promise.resolve({ id: task.id }) }
    );
    expect(snoozeRes.status).toBe(200);

    // User B sees 0 tasks and gets 404 patching User A's task
    mockGetAuth.mockResolvedValue(userB);
    const listB = await getTasks(
      new NextRequest("http://localhost:3000/api/tasks")
    );
    expect(((await listB.json()) as { tasks: unknown[] }).tasks).toHaveLength(0);

    const patchB = await patchTask(
      new NextRequest(`http://localhost:3000/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: "completed" }),
      }),
      { params: Promise.resolve({ id: task.id }) }
    );
    expect(patchB.status).toBe(404);
  });

  it("supports routine creation, pausing, and RRULE validation", async () => {
    mockGetAuth.mockResolvedValue(userA);
    const invalidRes = await postRoutine(
      new NextRequest("http://localhost:3000/api/routines", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: "Bad Rule",
          rrule_text: "INVALID",
          timezone: "Asia/Kolkata",
        }),
      })
    );
    expect(invalidRes.status).toBe(422);

    const validRes = await postRoutine(
      new NextRequest("http://localhost:3000/api/routines", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: "Evening Wind Down",
          rrule_text: "FREQ=DAILY;INTERVAL=1",
          timezone: "Asia/Kolkata",
          start_time_local: "21:30",
        }),
      })
    );
    expect(validRes.status).toBe(201);
    const { routine } = (await validRes.json()) as { routine: { id: string } };

    const pauseRes = await patchRoutine(
      new NextRequest(`http://localhost:3000/api/routines/${routine.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ is_paused: true }),
      }),
      { params: Promise.resolve({ id: routine.id }) }
    );
    expect(pauseRes.status).toBe(200);
    expect(
      ((await pauseRes.json()) as { routine: { is_paused: boolean } }).routine
        .is_paused
    ).toBe(true);
  });
});
