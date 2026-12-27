"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Badge,
  Button,
  EditorialCard,
  EmptyState,
  Input,
  Label,
  StatusBanner,
} from "@/components/ui/primitives";
import { TimezoneSelect } from "@/components/ui/TimezoneSelect";
import { formatUtcInUserTz } from "@/lib/date";
import type {
  NotificationHistoryRow,
  NotificationPreferencesRow,
} from "@/modules/notifications/types";
import type { ReminderCategory } from "@/modules/routine/types";
import type { ActionState } from "@/services/auth/actions";
import { saveNotificationPreferencesAction } from "./actions";

const initialState: ActionState = { status: "idle" };

const CATEGORIES: ReminderCategory[] = [
  "routine",
  "task",
  "deadline",
  "bill",
  "budget_alert",
  "grocery",
  "meal",
  "water",
  "habit",
  "goal",
  "ai_insight",
  "daily_summary",
];

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function NotificationsClient({
  notifications,
  preferences,
  vapidPublicKey,
  pushSubscriptionCount,
}: {
  notifications: NotificationHistoryRow[];
  preferences: NotificationPreferencesRow;
  vapidPublicKey: string;
  pushSubscriptionCount: number;
}) {
  const router = useRouter();
  const [prefState, prefAction, savingPrefs] = useActionState(
    saveNotificationPreferencesAction,
    initialState
  );
  const [categoryFilter, setCategoryFilter] = useState("");
  const [pushMessage, setPushMessage] = useState<string | null>(null);
  const [subscribing, setSubscribing] = useState(false);

  const [inAppEnabled, setInAppEnabled] = useState(preferences.in_app_enabled);
  const [pushEnabled, setPushEnabled] = useState(preferences.push_enabled);
  const [quietHoursEnabled, setQuietHoursEnabled] = useState(
    preferences.quiet_hours_enabled
  );
  const [quietStartLocal, setQuietStartLocal] = useState(
    preferences.quiet_start_local
  );
  const [quietEndLocal, setQuietEndLocal] = useState(
    preferences.quiet_end_local
  );
  const [dailySummaryTimeLocal, setDailySummaryTimeLocal] = useState(
    preferences.daily_summary_time_local
  );
  const [dailySummaryEnabled, setDailySummaryEnabled] = useState(
    preferences.daily_summary_enabled
  );
  const [notifTimezone, setNotifTimezone] = useState(preferences.timezone);
  const [categorySettings, setCategorySettings] = useState<
    Record<ReminderCategory, boolean>
  >(() => {
    const map = {} as Record<ReminderCategory, boolean>;
    for (const cat of CATEGORIES) {
      map[cat] = preferences.category_settings[cat] !== false;
    }
    return map;
  });

  useEffect(() => {
    if (prefState.status === "success") {
      router.refresh();
    }
  }, [prefState, router]);

  const visible = categoryFilter
    ? notifications.filter((n) => n.category === categoryFilter)
    : notifications;

  async function handleAction(
    id: string,
    action: "mark_read" | "mark_unread" | "dismiss" | "snooze"
  ) {
    await fetch(`/api/notifications/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, snooze_minutes: 30 }),
    });
    router.refresh();
  }

  async function markAllRead() {
    await fetch("/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "mark_all_read" }),
    });
    router.refresh();
  }

  async function enableBrowserPush() {
    setPushMessage(null);
    if (
      typeof window === "undefined" ||
      !("Notification" in window) ||
      !("serviceWorker" in navigator)
    ) {
      setPushMessage("Web Push is not supported in this browser environment.");
      return;
    }
    if (!vapidPublicKey) {
      setPushMessage(
        "VAPID public key is not configured yet. Add NEXT_PUBLIC_VAPID_PUBLIC_KEY in environment settings."
      );
      return;
    }
    setSubscribing(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setPushMessage("Notification permission was not granted.");
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const keyBytes = urlBase64ToUint8Array(vapidPublicKey);
      const sub = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes.buffer as ArrayBuffer,
      });
      const json = sub.toJSON();
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: sub.endpoint,
          keys: {
            p256dh: json.keys?.p256dh ?? "",
            auth: json.keys?.auth ?? "",
          },
        }),
      });
      if (!res.ok) throw new Error("Subscription registration failed.");
      setPushMessage("Push subscription registered for this device.");
      router.refresh();
    } catch (err) {
      setPushMessage(
        err instanceof Error ? err.message : "Could not subscribe to push."
      );
    } finally {
      setSubscribing(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Web Push & iOS/iPadOS Guidance */}
      <EditorialCard className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Web Push & Device Delivery</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Active device subscriptions: {pushSubscriptionCount} · Scheduled via
              server cron &amp; Cloud Firestore
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={subscribing}
            onClick={enableBrowserPush}
          >
            {subscribing ? "Connecting..." : "Enable Browser Push"}
          </Button>
        </div>
        {pushMessage ? <StatusBanner tone="info" message={pushMessage} /> : null}
        <p className="text-xs text-[var(--text-muted)] leading-relaxed">
          <strong>iOS / iPadOS Note:</strong> Apple requires installing this PWA
          to your Home Screen first (Safari Share → &ldquo;Add to Home Screen&rdquo;,
          iOS 16.4+) before granting notification permission. Browser PWAs do
          not guarantee native OS alarm-clock wakeups under aggressive battery
          saver modes.
        </p>
      </EditorialCard>

      {/* Inbox List */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold">Notification Inbox</h2>
            <select
              aria-label="Filter notifications by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="min-h-[40px] rounded-xl border-2 border-[#111111] bg-[var(--input-bg)] px-3 text-base sm:text-xs font-semibold text-[var(--text-primary)]"
            >
              <option value="">All Categories</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c.replace("_", " ")}
                </option>
              ))}
            </select>
          </div>
          {notifications.some((n) => !n.is_read) ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={markAllRead}
            >
              Mark all read
            </Button>
          ) : null}
        </div>

        {visible.length ? (
          <EditorialCard>
            <ul className="divide-y divide-[var(--border-subtle)]">
              {visible.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={
                          item.is_read
                            ? "font-medium text-[var(--text-secondary)]"
                            : "font-semibold"
                        }
                      >
                        {item.title}
                      </span>
                      <Badge tone={item.is_read ? "neutral" : "brand"}>
                        {item.is_read ? "Read" : "Unread"}
                      </Badge>
                      <Badge tone="gold">
                        {item.category.replace("_", " ")}
                      </Badge>
                    </div>
                    {item.body ? (
                      <p className="mt-1 text-xs text-[var(--text-secondary)]">
                        {item.body}
                      </p>
                    ) : null}
                    <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                      {formatUtcInUserTz(item.created_at, preferences.timezone)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        handleAction(
                          item.id,
                          item.is_read ? "mark_unread" : "mark_read"
                        )
                      }
                    >
                      {item.is_read ? "Mark unread" : "Mark read"}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => handleAction(item.id, "snooze")}
                    >
                      Snooze 30m
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleAction(item.id, "dismiss")}
                    >
                      Dismiss
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </EditorialCard>
        ) : (
          <EmptyState
            title="Inbox clear"
            description="Scheduled reminders, budget alerts, and daily summaries will appear here."
          />
        )}
      </section>

      {/* Quiet Hours & Category Preferences */}
      <EditorialCard>
        <h2 className="text-lg font-semibold">
          Quiet Hours & Category Preferences
        </h2>
        <form action={prefAction} className="mt-4 space-y-5">
          {prefState.status === "error" && prefState.message ? (
            <StatusBanner tone="error" message={prefState.message} />
          ) : null}
          {prefState.status === "success" && prefState.message ? (
            <StatusBanner tone="success" message={prefState.message} />
          ) : null}

          <div className="grid gap-4 sm:grid-cols-3">
            <label className="flex items-center gap-2.5 text-sm font-semibold cursor-pointer">
              <input
                type="checkbox"
                name="in_app_enabled"
                checked={inAppEnabled}
                onChange={(e) => setInAppEnabled(e.target.checked)}
                className="h-4 w-4 accent-[#111111]"
              />
              <span>In-App Inbox</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm font-semibold cursor-pointer">
              <input
                type="checkbox"
                name="push_enabled"
                checked={pushEnabled}
                onChange={(e) => setPushEnabled(e.target.checked)}
                className="h-4 w-4 accent-[#111111]"
              />
              <span>Web Push Notifications</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm font-semibold cursor-pointer">
              <input
                type="checkbox"
                name="quiet_hours_enabled"
                checked={quietHoursEnabled}
                onChange={(e) => setQuietHoursEnabled(e.target.checked)}
                className="h-4 w-4 accent-[#111111]"
              />
              <span>Respect Quiet Hours</span>
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="quiet_start_local">Quiet Start</Label>
              <Input
                id="quiet_start_local"
                name="quiet_start_local"
                type="time"
                value={quietStartLocal}
                onChange={(e) => setQuietStartLocal(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="quiet_end_local">Quiet End</Label>
              <Input
                id="quiet_end_local"
                name="quiet_end_local"
                type="time"
                value={quietEndLocal}
                onChange={(e) => setQuietEndLocal(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="daily_summary_time_local">Daily Summary</Label>
              <Input
                id="daily_summary_time_local"
                name="daily_summary_time_local"
                type="time"
                value={dailySummaryTimeLocal}
                onChange={(e) => setDailySummaryTimeLocal(e.target.value)}
              />
            </div>
          </div>

          <div>
            <Label htmlFor="notif_timezone">Timezone</Label>
            <TimezoneSelect
              id="notif_timezone"
              name="timezone"
              value={notifTimezone}
              onChange={setNotifTimezone}
              required
            />
          </div>

          <label className="flex items-center gap-2.5 text-sm font-semibold cursor-pointer">
            <input
              type="checkbox"
              name="daily_summary_enabled"
              checked={dailySummaryEnabled}
              onChange={(e) => setDailySummaryEnabled(e.target.checked)}
              className="h-4 w-4 accent-[#111111]"
            />
            <span>Receive daily morning summary</span>
          </label>

          <div>
            <Label>Enabled Notification Categories</Label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {CATEGORIES.map((cat) => (
                <label
                  key={cat}
                  className="flex items-center gap-2 rounded-xl border-2 border-[var(--border-subtle)] bg-[var(--bg-cream)] px-3 py-2.5 text-xs font-bold cursor-pointer hover:border-[var(--border-ink)]"
                >
                  <input
                    type="checkbox"
                    name={`cat_${cat}`}
                    checked={categorySettings[cat] !== false}
                    onChange={(e) =>
                      setCategorySettings((prev) => ({
                        ...prev,
                        [cat]: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 accent-[#111111]"
                  />
                  <span className="capitalize">{cat.replace("_", " ")}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={savingPrefs}>
              {savingPrefs ? "Saving..." : "Save Notification Preferences"}
            </Button>
          </div>
        </form>
      </EditorialCard>
    </div>
  );
}
