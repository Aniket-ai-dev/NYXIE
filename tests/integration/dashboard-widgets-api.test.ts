// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  loadHarnessState,
  resetHarnessState,
  saveHarnessState,
} from "@/services/database/harness";
import {
  GET as getWidgetsRoute,
  PATCH as patchWidgetsRoute,
} from "@/app/api/preferences/dashboard-widgets/route";
import { GET as getSearchIndexRoute } from "@/app/api/command-palette/search-index/route";
import { createTransaction, createWallet } from "@/modules/finance/service";
import { createTask } from "@/modules/routine/service";
import { getUserIdentityBundle } from "@/services/database/identity";

const mockGetAuth = vi.fn();
vi.mock("@/services/auth/session", () => ({
  getAuthenticatedUser: () => mockGetAuth(),
  LOCAL_SESSION_COOKIE: "lifeos_local_session",
}));

describe("Phase 1A dashboard widgets & command palette APIs", () => {
  const userA = {
    id: "11111111-1111-4111-8111-111111111111",
    email: "a@nyxie.app",
    emailVerified: true,
  };
  const userB = {
    id: "22222222-2222-4222-8222-222222222222",
    email: "b@nyxie.app",
    emailVerified: true,
  };

  beforeEach(() => {
    resetHarnessState();
    const state = loadHarnessState();
    const now = new Date().toISOString();
    state.users.push(
      {
        id: userA.id,
        email: userA.email,
        passwordHash: "synthetic",
        passwordSalt: "synthetic",
        emailVerified: true,
        createdAt: now,
      },
      {
        id: userB.id,
        email: userB.email,
        passwordHash: "synthetic",
        passwordSalt: "synthetic",
        emailVerified: true,
        createdAt: now,
      }
    );
    saveHarnessState(state);
    mockGetAuth.mockResolvedValue(null);
  });

  it("blocks unauthenticated widget access and persists presentation-only layout without altering enabled_modules", async () => {
    const unauth = await getWidgetsRoute(
      new NextRequest("http://localhost:3000/api/preferences/dashboard-widgets")
    );
    expect(unauth.status).toBe(401);

    mockGetAuth.mockResolvedValue(userA);
    const patchRes = await patchWidgetsRoute(
      new NextRequest("http://localhost:3000/api/preferences/dashboard-widgets", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          dashboard_widgets: [
            { id: "habits", visible: true, order: 0 },
            { id: "top3", visible: false, order: 1 },
            { id: "bogus_id", visible: false, order: 2 },
          ],
        }),
      })
    );
    expect(patchRes.status).toBe(200);
    const json = (await patchRes.json()) as {
      dashboard_widgets: Array<{ id: string; visible: boolean; order: number }>;
      isCustomized: boolean;
    };
    expect(json.isCustomized).toBe(true);
    expect(json.dashboard_widgets[0]?.id).toBe("habits");
    expect(json.dashboard_widgets.some((w) => w.id === "bogus_id")).toBe(false);

    // Must NEVER mutate enabled_modules
    const bundle = await getUserIdentityBundle(userA.id);
    expect(bundle).not.toBeNull();
    expect(bundle?.preferences.enabled_modules.routine).toBe(true);
    expect(bundle?.preferences.enabled_modules.habits).toBe(true);

    // Tenant isolation: User B still gets defaults
    mockGetAuth.mockResolvedValue(userB);
    const bRes = await getWidgetsRoute(
      new NextRequest("http://localhost:3000/api/preferences/dashboard-widgets")
    );
    const bJson = (await bRes.json()) as { isCustomized: boolean };
    expect(bJson.isCustomized).toBe(false);

    // Reset works cleanly
    mockGetAuth.mockResolvedValue(userA);
    const resetRes = await patchWidgetsRoute(
      new NextRequest("http://localhost:3000/api/preferences/dashboard-widgets", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reset: true }),
      })
    );
    expect(resetRes.status).toBe(200);
    expect(((await resetRes.json()) as { isCustomized: boolean }).isCustomized).toBe(
      false
    );
  });

  it("enforces privacy boundaries on command palette search index (excludes transaction notes & other users)", async () => {
    const w = await createWallet(userA.id, {
      name: "Bank",
      type: "bank",
      currency: "INR",
      opening_balance_minor: 100000,
    });
    await createTransaction(userA.id, {
      wallet_id: w.id,
      type: "expense",
      status: "actual",
      amount_minor: 5000,
      currency: "INR",
      category_name: "Personal",
      payment_method: "upi",
      merchant_or_title: "Private Clinic",
      notes: "SENSITIVE_PRIVATE_NOTE_XYZ",
      source_module: "manual",
    });
    await createTask(userA.id, {
      title: "Review annual goals",
      notes: "TASK_SECRET_NOTE_ABC",
      category: "Personal",
      priority: "high",
      status: "todo",
      timezone: "Asia/Kolkata",
    });
    await createTask(userB.id, {
      title: "User B secret task",
      notes: "",
      category: "Personal",
      priority: "low",
      status: "todo",
      timezone: "Asia/Kolkata",
    });

    mockGetAuth.mockResolvedValue(userA);
    const res = await getSearchIndexRoute(
      new NextRequest("http://localhost:3000/api/command-palette/search-index")
    );
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain("Review annual goals");
    expect(text).not.toContain("SENSITIVE_PRIVATE_NOTE_XYZ");
    expect(text).not.toContain("TASK_SECRET_NOTE_ABC");
    expect(text).not.toContain("Private Clinic");
    expect(text).not.toContain("User B secret task");
  });
});
