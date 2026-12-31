"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  EditorialCard,
  Input,
  Label,
  Select,
  StatusBanner,
} from "@/components/ui/primitives";
import { TimezoneSelect } from "@/components/ui/TimezoneSelect";
import { minorToDecimalInput } from "@/lib/money";
import { updateSettingsAction, type ActionState } from "@/services/auth/actions";
import type {
  EnabledModulesMap,
  ProfileRow,
  UserPreferencesRow,
  UserSettingsRow,
} from "@/types/database";

const initialState: ActionState = { status: "idle" };

const MODULE_LABELS: Array<{ key: keyof EnabledModulesMap; label: string }> = [
  { key: "finance", label: "Personal Finance" },
  { key: "ration", label: "Monthly Ration & Groceries" },
  { key: "routine", label: "Daily Routines & Tasks" },
  { key: "habits", label: "Habits" },
  { key: "goals", label: "Personal Goals" },
  { key: "nutrition", label: "Food & Nutrition" },
  { key: "ai", label: "Optional AI Assistant" },
];

export function SettingsFormClient({
  profile,
  preferences,
  settings,
}: {
  profile: ProfileRow;
  preferences: UserPreferencesRow;
  settings: UserSettingsRow;
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(
    updateSettingsAction,
    initialState
  );

  const [displayName, setDisplayName] = useState(profile.display_name);
  const [currency, setCurrency] = useState(preferences.currency);
  const [timezone, setTimezone] = useState(preferences.timezone);
  const [monthlyBudget, setMonthlyBudget] = useState(() =>
    minorToDecimalInput(
      preferences.monthly_budget_target_minor,
      preferences.currency
    )
  );
  const [wakeTimeLocal, setWakeTimeLocal] = useState(
    preferences.wake_time_local
  );
  const [sleepTimeLocal, setSleepTimeLocal] = useState(
    preferences.sleep_time_local
  );
  const [themeMode, setThemeMode] = useState<
    "light" | "dark" | "high_contrast"
  >(settings.theme_mode);
  const [dateFormat, setDateFormat] = useState(settings.date_format);
  const [weekStartsOn, setWeekStartsOn] = useState(
    String(settings.week_starts_on)
  );
  const [compactMode, setCompactMode] = useState(settings.compact_mode);
  const [enabledModules, setEnabledModules] = useState<EnabledModulesMap>(
    () => ({ ...preferences.enabled_modules })
  );

  useEffect(() => {
    return () => {
      window.dispatchEvent(
        new CustomEvent("nyxe:theme-preview", { detail: null })
      );
    };
  }, []);

  useEffect(() => {
    if (state.status === "success") {
      router.refresh();
    }
  }, [state, router]);

  function handleThemeChange(nextTheme: "light" | "dark" | "high_contrast") {
    setThemeMode(nextTheme);
    window.dispatchEvent(
      new CustomEvent("nyxe:theme-preview", { detail: nextTheme })
    );
  }

  return (
    <form action={formAction} className="space-y-6">
      {state.status === "error" && state.message ? (
        <StatusBanner tone="error" message={state.message} />
      ) : null}
      {state.status === "success" && state.message ? (
        <StatusBanner tone="success" message={state.message} />
      ) : null}

      <EditorialCard className="space-y-4">
        <h2 className="text-lg font-semibold">General &amp; Regional</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="displayName">Display Name</Label>
            <Input
              id="displayName"
              name="displayName"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor="currency">Currency</Label>
            <Select
              id="currency"
              name="currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
            >
              <option value="INR">INR (₹)</option>
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
              <option value="GBP">GBP (£)</option>
              <option value="AED">AED</option>
              <option value="SGD">SGD (S$)</option>
            </Select>
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="timezone">IANA Timezone</Label>
            <TimezoneSelect
              id="timezone"
              name="timezone"
              value={timezone}
              onChange={setTimezone}
              required
            />
          </div>
          <div>
            <Label htmlFor="monthlyBudget">Monthly Budget Target</Label>
            <Input
              id="monthlyBudget"
              name="monthlyBudget"
              value={monthlyBudget}
              onChange={(e) => setMonthlyBudget(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="wakeTimeLocal">Wake Time</Label>
              <Input
                id="wakeTimeLocal"
                name="wakeTimeLocal"
                type="time"
                value={wakeTimeLocal}
                onChange={(e) => setWakeTimeLocal(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="sleepTimeLocal">Sleep Time</Label>
              <Input
                id="sleepTimeLocal"
                name="sleepTimeLocal"
                type="time"
                value={sleepTimeLocal}
                onChange={(e) => setSleepTimeLocal(e.target.value)}
              />
            </div>
          </div>
        </div>
      </EditorialCard>

      <EditorialCard className="space-y-4">
        <h2 className="text-lg font-semibold">Appearance &amp; Calendar</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <Label htmlFor="themeMode">Theme Mode</Label>
            <Select
              id="themeMode"
              name="themeMode"
              value={themeMode}
              onChange={(e) =>
                handleThemeChange(
                  e.target.value as "light" | "dark" | "high_contrast"
                )
              }
            >
              <option value="light">Neo-Brutalist Cream (Default)</option>
              <option value="dark">Neo-Brutalist Dark</option>
              <option value="high_contrast">High Contrast</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="dateFormat">Date Format</Label>
            <Select
              id="dateFormat"
              name="dateFormat"
              value={dateFormat}
              onChange={(e) => setDateFormat(e.target.value)}
            >
              <option value="dd MMM yyyy">26 Dec 2026</option>
              <option value="yyyy-MM-dd">2026-12-26</option>
              <option value="MM/dd/yyyy">12/26/2026</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="weekStartsOn">Week Starts On</Label>
            <Select
              id="weekStartsOn"
              name="weekStartsOn"
              value={weekStartsOn}
              onChange={(e) => setWeekStartsOn(e.target.value)}
            >
              <option value="1">Monday</option>
              <option value="0">Sunday</option>
              <option value="6">Saturday</option>
            </Select>
          </div>
        </div>

        <label className="inline-flex min-h-[44px] items-center gap-2.5 text-sm font-semibold cursor-pointer">
          <input
            type="checkbox"
            name="compactMode"
            checked={compactMode}
            onChange={(e) => setCompactMode(e.target.checked)}
            className="h-4 w-4 accent-[#111111]"
          />
          <span>Compact density mode</span>
        </label>
      </EditorialCard>

      <EditorialCard className="space-y-4">
        <h2 className="text-lg font-extrabold">Enabled Modules</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {MODULE_LABELS.map((m) => (
            <label
              key={m.key}
              className="flex min-h-[48px] items-center gap-3 rounded-xl border-2 border-[var(--border-subtle)] bg-[var(--bg-cream)] p-3 text-sm font-semibold cursor-pointer hover:border-[var(--border-ink)]"
            >
              <input
                type="checkbox"
                name={`mod_${m.key}`}
                checked={enabledModules[m.key]}
                onChange={(e) =>
                  setEnabledModules((prev) => ({
                    ...prev,
                    [m.key]: e.target.checked,
                  }))
                }
                className="h-4 w-4 accent-[#111111]"
              />
              <span>{m.label}</span>
            </label>
          ))}
        </div>
      </EditorialCard>

      <div className="flex justify-end">
        <Button type="submit" disabled={pending} size="lg">
          {pending ? "Saving..." : "Save Settings"}
        </Button>
      </div>
    </form>
  );
}
