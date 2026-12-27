// @vitest-environment node
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APP_CONFIG } from "@/lib/config";
import {
  ensureHarnessUserIdentity,
  loadHarnessState,
  resetHarnessState,
  saveHarnessState,
} from "@/services/database/harness";
import {
  EXPORT_COLLECTIONS,
  clearAllUserData,
  exportUserSnapshot,
  getUserIdentityBundle,
} from "@/services/database/identity";

const mockRequireAuth = vi.fn();
const mockRevalidatePath = vi.fn();

vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => mockRevalidatePath(...args),
}));

vi.mock("@/services/auth/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/auth/session")>();
  return {
    ...actual,
    requireAuthenticatedUser: () => mockRequireAuth(),
  };
});

import { clearAllUserDataAction } from "@/services/auth/actions";

function createHarnessCollectionRow(
  userId: string,
  extra: Record<string, unknown> = {}
) {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    user_id: userId,
    created_at: now,
    updated_at: now,
    ...extra,
  };
}

describe("clearAllUserData & clearAllUserDataAction", () => {
  const userA = "1111aaaa-1111-4111-8111-111111111111";
  const userB = "2222bbbb-2222-4222-8222-222222222222";

  const extraCollections = [
    "_idempotency",
    "ai_connections",
    "push_subscriptions",
    "notification_jobs",
    "notification_preferences",
    "ai_preferences",
    "nutrition_goals",
  ];

  function seedRichWorkspaceData() {
    const state = loadHarnessState();
    const now = new Date().toISOString();
    state.users.push(
      {
        id: userA,
        email: "alpha@example.com",
        passwordHash: "hash-a",
        passwordSalt: "salt-a",
        emailVerified: true,
        createdAt: now,
      },
      {
        id: userB,
        email: "bravo@example.com",
        passwordHash: "hash-b",
        passwordSalt: "salt-b",
        emailVerified: true,
        createdAt: now,
      }
    );
    ensureHarnessUserIdentity(state, userA, "Alpha Custom");
    ensureHarnessUserIdentity(state, userB, "Bravo User");

    // Customize userA profile, preferences, and settings
    const profileA = state.profiles.find((p) => p.user_id === userA);
    if (profileA) {
      profileA.display_name = "Custom Alpha Name";
      profileA.avatar_url = "https://example.com/avatar.png";
      profileA.onboarding_completed = true;
    }
    const prefA = state.user_preferences.find((p) => p.user_id === userA);
    if (prefA) {
      prefA.currency = "EUR";
      prefA.timezone = "Europe/Berlin";
      prefA.wake_time_local = "05:30";
      prefA.sleep_time_local = "23:15";
      prefA.monthly_budget_target_minor = 450000;
      prefA.enabled_modules.nutrition = true;
    }
    const settingsA = state.user_settings.find((s) => s.user_id === userA);
    if (settingsA) {
      settingsA.theme_mode = "dark";
      settingsA.compact_mode = true;
      settingsA.week_starts_on = 0;
      settingsA.welcome_tour_completed = true;
    }

    // Seed every exportable + system/internal collection for userA and userB
    for (const col of [...EXPORT_COLLECTIONS, ...extraCollections]) {
      state.collections[col] = state.collections[col] ?? [];
      state.collections[col].push(
        createHarnessCollectionRow(userA, { title: `A-${col}` }),
        createHarnessCollectionRow(userB, { title: `B-${col}` })
      );
    }

    state.audit_logs.push(
      {
        id: crypto.randomUUID(),
        user_id: userA,
        action: "settings_updated",
        entity_type: "settings",
        entity_id: userA,
        metadata: { source: "test" },
        ip_hash: null,
        created_at: now,
      },
      {
        id: crypto.randomUUID(),
        user_id: userB,
        action: "ai_key_saved",
        entity_type: "ai_connection",
        entity_id: userB,
        metadata: { source: "test" },
        ip_hash: null,
        created_at: now,
      }
    );

    saveHarnessState(state);

    // Seed local disk receipts for both users
    const receiptA = path.join(process.cwd(), ".tmp", "receipts", userA);
    const receiptB = path.join(process.cwd(), ".tmp", "receipts", userB);
    fs.mkdirSync(receiptA, { recursive: true });
    fs.mkdirSync(receiptB, { recursive: true });
    fs.writeFileSync(path.join(receiptA, "receipt.png"), Buffer.from("png-a"));
    fs.writeFileSync(path.join(receiptB, "keep.png"), Buffer.from("png-b"));
  }

  beforeEach(() => {
    resetHarnessState();
    mockRequireAuth.mockReset();
    mockRevalidatePath.mockReset();
    seedRichWorkspaceData();
  });

  afterEach(() => {
    for (const uid of [userA, userB]) {
      fs.rmSync(path.join(process.cwd(), ".tmp", "receipts", uid), {
        recursive: true,
        force: true,
      });
    }
  });

  it("wipes 100% of saved records, logs, preferences, and receipts for the user while keeping account authenticated and userB untouched", async () => {
    await clearAllUserData(userA);

    const state = loadHarnessState();
    // User accounts stay intact
    expect(state.users.some((u) => u.id === userA)).toBe(true);
    expect(state.users.some((u) => u.id === userB)).toBe(true);

    // Zero rows left for userA across EVERY collection in harness state
    for (const [col, rows] of Object.entries(state.collections)) {
      const aRows = rows.filter((r) => r.user_id === userA);
      expect(
        aRows,
        `Expected collection "${col}" for userA to be empty`
      ).toEqual([]);
      const bRows = rows.filter((r) => r.user_id === userB);
      expect(
        bRows.length,
        `Expected collection "${col}" for userB to remain intact`
      ).toBe(1);
    }

    // Security audit logs for userA cleared; userB untouched
    expect(state.audit_logs.filter((a) => a.user_id === userA)).toEqual([]);
    expect(state.audit_logs.filter((a) => a.user_id === userB)).toHaveLength(1);

    // Local receipt files wiped for userA; preserved for userB
    expect(
      fs.existsSync(path.join(process.cwd(), ".tmp", "receipts", userA))
    ).toBe(false);
    expect(
      fs.existsSync(
        path.join(process.cwd(), ".tmp", "receipts", userB, "keep.png")
      )
    ).toBe(true);

    // Snapshot export returns completely empty modules across all collections & audit logs
    const snapshotA = await exportUserSnapshot(userA);
    for (const col of [
      ...EXPORT_COLLECTIONS,
      "ai_preferences",
      "nutrition_goals",
      "notification_preferences",
      "ai_connections",
    ]) {
      expect(snapshotA.modules[col]).toEqual([]);
    }
    expect(snapshotA.auditLogs).toEqual([]);

    // Clean factory-default identity/preferences/settings restored without trapping in onboarding/tour
    const bundleA = await getUserIdentityBundle(userA);
    expect(bundleA).not.toBeNull();
    expect(bundleA?.profile.display_name).toBe("alpha");
    expect(bundleA?.profile.avatar_url).toBeNull();
    expect(bundleA?.profile.onboarding_completed).toBe(true);
    expect(bundleA?.preferences.currency).toBe(APP_CONFIG.defaultCurrency);
    expect(bundleA?.preferences.timezone).toBe(APP_CONFIG.defaultTimezone);
    expect(bundleA?.preferences.monthly_budget_target_minor).toBe(0);
    expect(bundleA?.preferences.enabled_modules).toEqual(
      APP_CONFIG.defaultEnabledModules
    );
    expect(bundleA?.settings.theme_mode).toBe("light");
    expect(bundleA?.settings.compact_mode).toBe(false);
    expect(bundleA?.settings.welcome_tour_completed).toBe(true);
    expect(bundleA?.recentAuditLogs).toEqual([]);
  });

  it("clearAllUserDataAction enforces exact CLEAR confirmation before wiping data", async () => {
    mockRequireAuth.mockResolvedValue({
      id: userA,
      email: "alpha@example.com",
      emailVerified: true,
    });

    const badForm = new FormData();
    badForm.set("confirmation", "clear");
    const badRes = await clearAllUserDataAction({ status: "idle" }, badForm);
    expect(badRes.status).toBe("error");
    expect(badRes.message).toContain('"CLEAR"');

    // Data must remain completely untouched after rejected confirmation
    const beforeState = loadHarnessState();
    expect(
      (beforeState.collections.transactions ?? []).filter(
        (r) => r.user_id === userA
      )
    ).toHaveLength(1);

    const goodForm = new FormData();
    goodForm.set("confirmation", "  CLEAR  ");
    const goodRes = await clearAllUserDataAction({ status: "idle" }, goodForm);
    expect(goodRes.status).toBe("success");
    expect(goodRes.message).toContain("remains signed in");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/", "layout");

    const afterState = loadHarnessState();
    expect(
      (afterState.collections.transactions ?? []).filter(
        (r) => r.user_id === userA
      )
    ).toEqual([]);
    expect(
      (afterState.collections.transactions ?? []).filter(
        (r) => r.user_id === userB
      )
    ).toHaveLength(1);
  });
});
