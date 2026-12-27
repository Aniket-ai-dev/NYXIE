// @vitest-environment node
import crypto from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ensureHarnessUserIdentity,
  loadHarnessState,
  resetHarnessState,
  saveHarnessState,
} from "@/services/database/harness";
import { getUserIdentityBundle } from "@/services/database/identity";
import { getNotificationPreferences } from "@/modules/notifications/scheduler";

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

import { updateSettingsAction } from "@/services/auth/actions";
import { saveNotificationPreferencesAction } from "@/app/(dashboard)/notifications/actions";

describe("Settings & Notification preferences actions (theme + timezone)", () => {
  const userId = "7777aaaa-7777-4777-8777-777777777777";

  beforeEach(() => {
    resetHarnessState();
    mockRevalidatePath.mockReset();
    const state = loadHarnessState();
    state.users.push({
      id: userId,
      email: "theme@example.com",
      passwordHash: "hash",
      passwordSalt: "salt",
      emailVerified: true,
      createdAt: new Date().toISOString(),
    });
    ensureHarnessUserIdentity(state, userId, "Theme Tester");
    saveHarnessState(state);

    mockRequireAuth.mockReset().mockResolvedValue({
      id: userId,
      email: "theme@example.com",
      emailVerified: true,
    });
  });

  it("persists themeMode and timezone and revalidates layout via updateSettingsAction", async () => {
    const fd = new FormData();
    fd.set("displayName", "Theme Tester");
    fd.set("currency", "USD");
    fd.set("timezone", "Asia/Kathmandu");
    fd.set("monthlyBudget", "2500");
    fd.set("wakeTimeLocal", "07:00");
    fd.set("sleepTimeLocal", "23:00");
    fd.set("themeMode", "dark");
    fd.set("dateFormat", "yyyy-MM-dd");
    fd.set("weekStartsOn", "0");
    fd.set("mod_finance", "on");
    fd.set("mod_routine", "on");

    const res = await updateSettingsAction({ status: "idle" }, fd);
    expect(res.status).toBe("success");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/", "layout");

    const bundle = await getUserIdentityBundle(userId);
    expect(bundle?.settings.theme_mode).toBe("dark");
    expect(bundle?.preferences.timezone).toBe("Asia/Kathmandu");
    expect(bundle?.preferences.currency).toBe("USD");

    // Verify high_contrast and invalid theme/timezone validation
    const hcForm = new FormData();
    hcForm.set("displayName", "Theme Tester");
    hcForm.set("currency", "USD");
    hcForm.set("timezone", "UTC");
    hcForm.set("themeMode", "high_contrast");
    const hcRes = await updateSettingsAction({ status: "idle" }, hcForm);
    expect(hcRes.status).toBe("success");
    expect((await getUserIdentityBundle(userId))?.settings.theme_mode).toBe(
      "high_contrast"
    );
    expect((await getUserIdentityBundle(userId))?.preferences.timezone).toBe(
      "UTC"
    );

    const badThemeForm = new FormData();
    badThemeForm.set("displayName", "Theme Tester");
    badThemeForm.set("timezone", "UTC");
    badThemeForm.set("themeMode", "neon_pink");
    const badThemeRes = await updateSettingsAction(
      { status: "idle" },
      badThemeForm
    );
    expect(badThemeRes.status).toBe("error");
    expect(badThemeRes.message).toContain("valid theme mode");
  });

  it("seeds notification timezone from user preferences and revalidates /notifications on save", async () => {
    const state = loadHarnessState();
    const pref = state.user_preferences.find((p) => p.user_id === userId);
    if (pref) {
      pref.timezone = "Europe/Kyiv";
      pref.id = pref.id || crypto.randomUUID();
      saveHarnessState(state);
    }

    const initialNotifPrefs = await getNotificationPreferences(userId);
    expect(initialNotifPrefs.timezone).toBe("Europe/Kyiv");

    const fd = new FormData();
    fd.set("in_app_enabled", "on");
    fd.set("quiet_hours_enabled", "on");
    fd.set("quiet_start_local", "22:00");
    fd.set("quiet_end_local", "06:30");
    fd.set("daily_summary_time_local", "08:00");
    fd.set("timezone", "America/Argentina/Buenos_Aires");
    fd.set("cat_task", "on");

    const res = await saveNotificationPreferencesAction({ status: "idle" }, fd);
    expect(res.status).toBe("success");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/notifications");

    const updatedNotifPrefs = await getNotificationPreferences(userId);
    expect(updatedNotifPrefs.timezone).toBe("America/Argentina/Buenos_Aires");
  });
});
