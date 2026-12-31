import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AppShell } from "@/components/layout/AppShell";
import { resolveTimezone } from "@/lib/date";
import { TimezoneSelect } from "@/components/ui/TimezoneSelect";
import { SettingsFormClient } from "@/app/(dashboard)/settings/SettingsFormClient";
import type {
  EnabledModulesMap,
  ProfileRow,
  UserPreferencesRow,
  UserSettingsRow,
} from "@/types/database";

const mockRouterRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => "/settings",
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: mockRouterRefresh,
    back: vi.fn(),
  }),
}));

vi.mock("@/components/pwa/OfflineSyncBanner", () => ({
  OfflineSyncBanner: () => null,
}));

vi.mock("@/services/auth/actions", () => ({
  updateSettingsAction: vi.fn(async () => ({
    status: "success",
    message: "Preferences and settings saved.",
  })),
}));

const ALL_MODULES: EnabledModulesMap = {
  finance: true,
  ration: true,
  routine: true,
  habits: true,
  goals: true,
  nutrition: true,
  ai: true,
};

describe("Theme Mode synchronization & Full IANA Timezone Picker", () => {
  it("syncs AppShell data-theme to documentElement and responds to live theme previews", () => {
    const { container, unmount, rerender } = render(
      <AppShell
        userId="user-theme-1"
        displayName="Aarav"
        enabledModules={ALL_MODULES}
        themeMode="dark"
        welcomeTourCompleted
      >
        <div>Settings Content</div>
      </AppShell>
    );

    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(container.querySelector(".obsidian-shell")).toHaveAttribute(
      "data-theme",
      "dark"
    );

    act(() => {
      window.dispatchEvent(
        new CustomEvent("nyxe:theme-preview", { detail: "high_contrast" })
      );
    });

    expect(document.documentElement.getAttribute("data-theme")).toBe(
      "high_contrast"
    );
    expect(container.querySelector(".obsidian-shell")).toHaveAttribute(
      "data-theme",
      "high_contrast"
    );

    rerender(
      <AppShell
        userId="user-theme-1"
        displayName="Aarav"
        enabledModules={ALL_MODULES}
        themeMode="high_contrast"
        welcomeTourCompleted
      >
        <div>Settings Content</div>
      </AppShell>
    );
    expect(document.documentElement.getAttribute("data-theme")).toBe(
      "high_contrast"
    );

    unmount();
    expect(document.documentElement.getAttribute("data-theme")).toBeNull();
  });

  it("renders all IANA timezone options, filters by search, and detects browser timezone", () => {
    const onChange = vi.fn();
    render(
      <TimezoneSelect
        id="timezone"
        name="timezone"
        value="Asia/Kolkata"
        onChange={onChange}
      />
    );

    const select = screen.getByRole("combobox");
    const optionValues = Array.from(
      select.querySelectorAll("option")
    ).map((o) => o.getAttribute("value"));

    expect(optionValues.length).toBeGreaterThanOrEqual(400);
    expect(optionValues).toContain("UTC");
    expect(optionValues).toContain("Asia/Kolkata");
    expect(optionValues).toContain("Asia/Kathmandu");
    expect(optionValues).toContain("America/New_York");
    expect(optionValues).toContain("Pacific/Auckland");

    const filterInput = screen.getByLabelText("Filter timezones");
    fireEvent.change(filterInput, { target: { value: "Kathmandu" } });

    const filteredValues = Array.from(
      select.querySelectorAll("option")
    ).map((o) => o.getAttribute("value"));
    expect(filteredValues).toContain("Asia/Kathmandu");
    expect(filteredValues).toContain("Asia/Kolkata"); // selected value preserved

    fireEvent.change(select, { target: { value: "Asia/Kathmandu" } });
    expect(onChange).toHaveBeenCalledWith("Asia/Kathmandu");

    fireEvent.click(screen.getByRole("button", { name: /Detect/i }));
    const resolvedTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (resolvedTz) {
      expect(onChange).toHaveBeenCalledWith(resolveTimezone(resolvedTz));
    }
  });

  it("renders SettingsFormClient with Theme preview event and TimezoneSelect", () => {
    const previewEvents: Array<string | null> = [];
    const listener = (e: Event) => {
      previewEvents.push((e as CustomEvent<string | null>).detail);
    };
    window.addEventListener("nyxe:theme-preview", listener);

    const now = "2026-12-27T00:00:00.000Z";
    const profile: ProfileRow = {
      id: "p1",
      user_id: "u1",
      display_name: "Nora",
      avatar_url: null,
      onboarding_completed: true,
      created_at: now,
      updated_at: now,
    };
    const preferences: UserPreferencesRow = {
      id: "pr1",
      user_id: "u1",
      currency: "INR",
      timezone: "Asia/Kolkata",
      wake_time_local: "06:30",
      sleep_time_local: "22:30",
      monthly_budget_target_minor: 500000,
      enabled_modules: ALL_MODULES,
      created_at: now,
      updated_at: now,
    };
    const settings: UserSettingsRow = {
      id: "s1",
      user_id: "u1",
      theme_mode: "light",
      compact_mode: false,
      date_format: "dd MMM yyyy",
      week_starts_on: 1,
      welcome_tour_completed: true,
      created_at: now,
      updated_at: now,
    };

    const { unmount } = render(
      <SettingsFormClient
        profile={profile}
        preferences={preferences}
        settings={settings}
      />
    );

    const tzSelect = screen.getByLabelText("IANA Timezone");
    expect(tzSelect.tagName).toBe("SELECT");

    const themeSelect = screen.getByLabelText("Theme Mode");
    fireEvent.change(themeSelect, { target: { value: "dark" } });
    expect(previewEvents).toContain("dark");

    unmount();
    expect(previewEvents[previewEvents.length - 1]).toBeNull();
    window.removeEventListener("nyxe:theme-preview", listener);
  });
});
