// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ensureHarnessUserIdentity,
  loadHarnessState,
  resetHarnessState,
} from "@/services/database/harness";

const mockGetAuth = vi.fn();
vi.mock("@/services/auth/session", () => ({
  getAuthenticatedUser: () => mockGetAuth(),
  LOCAL_SESSION_COOKIE: "lifeos_local_session",
}));

import { POST as postWelcomeTour } from "@/app/api/profile/welcome-tour/route";

describe("POST /api/profile/welcome-tour integration", () => {
  const userA = {
    id: "cccc3333-3333-4333-8333-333333333333",
    email: "tour@test.com",
    emailVerified: true,
  };

  beforeEach(() => {
    resetHarnessState();
    mockGetAuth.mockReset();
    const state = loadHarnessState();
    ensureHarnessUserIdentity(state, userA.id, "Tour User");
  });

  it("blocks unauthenticated and cross-origin CSRF calls", async () => {
    mockGetAuth.mockResolvedValue(null);
    const unauthRes = await postWelcomeTour(
      new NextRequest("http://localhost:3000/api/profile/welcome-tour", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ completed: true }),
      })
    );
    expect(unauthRes.status).toBe(401);

    mockGetAuth.mockResolvedValue(userA);
    const csrfRes = await postWelcomeTour(
      new NextRequest("http://localhost:3000/api/profile/welcome-tour", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          host: "localhost:3000",
          origin: "https://evil.example.com",
        },
        body: JSON.stringify({ completed: true }),
      })
    );
    expect(csrfRes.status).toBe(403);
  });

  it("persists welcome_tour_completed flag and audit event for authenticated user", async () => {
    mockGetAuth.mockResolvedValue(userA);

    const res = await postWelcomeTour(
      new NextRequest("http://localhost:3000/api/profile/welcome-tour", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ completed: true }),
      })
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean; completed: boolean };
    expect(json).toEqual({ ok: true, completed: true });

    const state = loadHarnessState();
    const settings = state.user_settings.find((s) => s.user_id === userA.id);
    expect(settings?.welcome_tour_completed).toBe(true);
    expect(
      state.audit_logs.some(
        (a) => a.user_id === userA.id && a.action === "walkthrough.completed"
      )
    ).toBe(true);
  });
});
