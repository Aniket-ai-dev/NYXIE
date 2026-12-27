"use client";

import { useActionState } from "react";
import { APP_CONFIG } from "@/lib/config";
import { Button, Input, Label, Select, StatusBanner } from "@/components/ui/primitives";
import { TimezoneSelect } from "@/components/ui/TimezoneSelect";
import { saveOnboardingAction, type ActionState } from "@/services/auth/actions";
import type { EnabledModulesMap } from "@/types/database";

const initialState: ActionState = { status: "idle" };

const MODULE_OPTIONS: Array<{
  key: keyof EnabledModulesMap;
  title: string;
  desc: string;
}> = [
  { key: "finance", title: "Personal Finance", desc: "Budgets, wallets, expenses & income" },
  { key: "ration", title: "Ration & Groceries", desc: "Monthly ration lists & price tracker" },
  { key: "routine", title: "Routines & Tasks", desc: "Daily routines, calendar & reminders" },
  { key: "habits", title: "Habits", desc: "Daily/weekly streaks & consistency logs" },
  { key: "goals", title: "Personal Goals", desc: "Milestones & progress tracking" },
  { key: "nutrition", title: "Food & Nutrition (Optional)", desc: "Meal planning & macro logging" },
  { key: "ai", title: "Optional AI Assistant (BYOK)", desc: "Connect your own API key later" },
];

export function OnboardingForm({
  defaultDisplayName,
  defaultCurrency,
  defaultTimezone,
  defaultModules,
}: {
  defaultDisplayName: string;
  defaultCurrency: string;
  defaultTimezone: string;
  defaultModules: EnabledModulesMap;
}) {
  const [state, formAction, pending] = useActionState(
    saveOnboardingAction,
    initialState
  );

  return (
    <form action={formAction} className="space-y-6">
      {state.status === "error" && state.message ? (
        <StatusBanner tone="error" message={state.message} />
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Label htmlFor="displayName">Your display name</Label>
          <Input
            id="displayName"
            name="displayName"
            defaultValue={defaultDisplayName}
            required
          />
        </div>

        <div>
          <Label htmlFor="currency">Default currency</Label>
          <Select id="currency" name="currency" defaultValue={defaultCurrency}>
            <option value="INR">INR (₹ Indian Rupee)</option>
            <option value="USD">USD ($ US Dollar)</option>
            <option value="EUR">EUR (€ Euro)</option>
            <option value="GBP">GBP (£ Pound)</option>
            <option value="AED">AED (Dirham)</option>
            <option value="SGD">SGD (S$ Singapore Dollar)</option>
          </Select>
        </div>

        <div className="sm:col-span-2">
          <Label htmlFor="timezone">IANA Timezone</Label>
          <TimezoneSelect
            id="timezone"
            name="timezone"
            defaultValue={defaultTimezone}
            required
          />
        </div>

        <div>
          <Label htmlFor="monthlyBudget">Monthly budget target (optional)</Label>
          <Input
            id="monthlyBudget"
            name="monthlyBudget"
            type="text"
            inputMode="decimal"
            defaultValue="25000"
            placeholder="e.g. 25000"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="wakeTimeLocal">Wake time</Label>
            <Input
              id="wakeTimeLocal"
              name="wakeTimeLocal"
              type="time"
              defaultValue="06:30"
            />
          </div>
          <div>
            <Label htmlFor="sleepTimeLocal">Sleep time</Label>
            <Input
              id="sleepTimeLocal"
              name="sleepTimeLocal"
              type="time"
              defaultValue="22:30"
            />
          </div>
        </div>
      </div>

      <div>
        <Label>Active workspace modules</Label>
        <div className="grid gap-3 sm:grid-cols-2">
          {MODULE_OPTIONS.map((mod) => (
            <label
              key={mod.key}
              className="flex items-start gap-3 rounded-2xl border-2 border-[#111111] bg-[#FAF6EE] p-3.5 cursor-pointer shadow-[2px_2px_0_#111111] hover:bg-[#FDFD96] transition-colors"
            >
              <input
                type="checkbox"
                name={`mod_${mod.key}`}
                defaultChecked={defaultModules[mod.key]}
                className="mt-1 h-4 w-4 accent-[#111111]"
              />
              <span>
                <span className="block text-sm font-bold">{mod.title}</span>
                <span className="block text-xs text-[var(--text-secondary)]">
                  {mod.desc}
                </span>
              </span>
            </label>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border-2 border-[#111111] bg-[#DAF5F0] p-4 text-xs font-semibold text-[#111111] shadow-[2px_2px_0_#111111]">
        <strong>Manual-first note:</strong> {APP_CONFIG.appName} works completely
        without connecting an AI provider. Notification quiet hours and optional
        Web Push can be configured anytime in Inbox &amp; Settings.
      </div>

      <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-2">
        <button
          type="submit"
          name="skip"
          value="1"
          formNoValidate
          disabled={pending}
          className="min-h-[44px] text-sm font-bold text-[#111111] underline decoration-2 underline-offset-2 cursor-pointer"
        >
          Skip for now (use INR &amp; defaults)
        </button>
        <Button type="submit" disabled={pending} size="lg" className="w-full sm:w-auto">
          {pending ? "Saving setup..." : "Finish Setup & Enter Workspace"}
        </Button>
      </div>
    </form>
  );
}
