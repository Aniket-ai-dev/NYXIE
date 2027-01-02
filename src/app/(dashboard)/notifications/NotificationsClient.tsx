"use client";

import { useActionState, useCallback, useEffect, useState } from "react";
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
const SW_READY_TIMEOUT_MS = 10_000;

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

type PushStatusState =
  | "checking"
  | "not_supported"
  | "permission_default"
  | "permission_denied"
  | "not_subscribed"
  | "subscribing"
  | "subscribed"
  | "failed";

interface PushStatusApiPayload {
  vapidPublicKey: string;
  vapidConfigured: boolean;
  vapidKeyPairValid: boolean;
  vapidIssue: string | null;
  pushEnabled: boolean;
  activeSubscriptionCount: number;
  subscriptions: Array<{
    id: string;
    endpoint_hash: string;
    endpoint_host: string;
    user_agent: string;
    updated_at: string;
  }>;
}

interface PushDiagnostics {
  secureContext: boolean;
  hasNotificationApi: boolean;
  hasServiceWorkerApi: boolean;
  hasPushManagerApi: boolean;
  permission: NotificationPermission | "unsupported";
  swState: string;
  swScope: string;
  localSubscriptionPresent: boolean;
  localEndpointHost: string;
  vapidKeyMatch: boolean | null;
  serverSynced: boolean | null;
  lastError: string | null;
  lastTestSummary: string | null;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function getSafeEndpointHost(endpoint: string): string {
  try {
    return new URL(endpoint).hostname || "unknown";
  } catch {
    return "invalid-url";
  }
}

async function sha256Hex(value: string): Promise<string | null> {
  try {
    if (typeof crypto === "undefined" || !crypto.subtle) return null;
    const encoded = new TextEncoder().encode(value);
    const digest = await crypto.subtle.digest("SHA-256", encoded);
    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return null;
  }
}

function getBrowserSupport() {
  if (typeof window === "undefined") {
    return {
      secureContext: false,
      hasNotificationApi: false,
      hasServiceWorkerApi: false,
      hasPushManagerApi: false,
      supported: false,
    };
  }
  const hasNotificationApi = "Notification" in window;
  const hasServiceWorkerApi = "serviceWorker" in navigator;
  const hasPushManagerApi = "PushManager" in window;
  const secureContext = window.isSecureContext !== false;
  return {
    secureContext,
    hasNotificationApi,
    hasServiceWorkerApi,
    hasPushManagerApi,
    supported:
      secureContext &&
      hasNotificationApi &&
      hasServiceWorkerApi &&
      hasPushManagerApi,
  };
}

async function waitForServiceWorkerReady(
  timeoutMs = SW_READY_TIMEOUT_MS
): Promise<ServiceWorkerRegistration> {
  let reg = await navigator.serviceWorker.getRegistration("/");
  if (!reg) {
    reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  } else {
    reg.update().catch(() => {
      // Non-fatal update attempt
    });
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(
            new Error(
              "Service worker did not become ready within 10 seconds. Check that /sw.js loads cleanly and reload the page."
            )
          );
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function parseErrorResponse(
  res: Response,
  fallback: string
): Promise<string> {
  try {
    const data = (await res.json()) as {
      error?: string;
      code?: string;
      issues?: Array<{ path?: string; message?: string }>;
    };
    const issueMsg = data.issues?.[0]?.message;
    const base = issueMsg
      ? `${data.error ?? fallback} (${issueMsg})`
      : (data.error ?? fallback);
    return data.code ? `${base} [${data.code}, HTTP ${res.status}]` : `${base} [HTTP ${res.status}]`;
  } catch {
    return `${fallback} [HTTP ${res.status}]`;
  }
}

function getPushBadge(state: PushStatusState): {
  label: string;
  tone: "olive" | "gold" | "danger" | "neutral" | "sky";
} {
  switch (state) {
    case "subscribed":
      return { label: "Subscribed", tone: "olive" };
    case "subscribing":
      return { label: "Subscribing", tone: "sky" };
    case "not_supported":
      return { label: "Not supported", tone: "neutral" };
    case "permission_default":
    case "permission_denied":
      return { label: "Permission not granted", tone: "gold" };
    case "failed":
      return { label: "Subscription failed", tone: "danger" };
    case "checking":
      return { label: "Checking status...", tone: "neutral" };
    case "not_subscribed":
    default:
      return { label: "Not subscribed", tone: "neutral" };
  }
}

export function NotificationsClient({
  notifications,
  preferences,
  vapidPublicKey: initialVapidPublicKey,
  vapidConfigured: initialVapidConfigured = Boolean(initialVapidPublicKey),
  vapidKeyPairValid: initialVapidKeyPairValid = Boolean(initialVapidPublicKey),
  vapidIssue: initialVapidIssue = null,
  pushSubscriptionCount: initialSubscriptionCount,
  initialSubscriptionHashes = [],
}: {
  notifications: NotificationHistoryRow[];
  preferences: NotificationPreferencesRow;
  vapidPublicKey: string;
  vapidConfigured?: boolean;
  vapidKeyPairValid?: boolean;
  vapidIssue?: string | null;
  pushSubscriptionCount: number;
  initialSubscriptionHashes?: string[];
}) {
  const router = useRouter();
  const [prefState, prefAction, savingPrefs] = useActionState(
    saveNotificationPreferencesAction,
    initialState
  );
  const [categoryFilter, setCategoryFilter] = useState("");
  const [inboxError, setInboxError] = useState<string | null>(null);
  const [pushStatus, setPushStatus] = useState<PushStatusState>("checking");
  const [pushBanner, setPushBanner] = useState<{
    tone: "info" | "success" | "error";
    message: string;
  } | null>(null);
  const [subscribing, setSubscribing] = useState(false);
  const [unsubscribing, setUnsubscribing] = useState(false);
  const [testingPush, setTestingPush] = useState(false);
  const [refreshingStatus, setRefreshingStatus] = useState(false);

  const [vapidPublicKey, setVapidPublicKey] = useState(initialVapidPublicKey);
  const [vapidConfigured, setVapidConfigured] = useState(
    initialVapidConfigured
  );
  const [vapidKeyPairValid, setVapidKeyPairValid] = useState(
    initialVapidKeyPairValid
  );
  const [vapidIssue, setVapidIssue] = useState<string | null>(
    initialVapidIssue
  );
  const [activeSubCount, setActiveSubCount] = useState(
    initialSubscriptionCount
  );
  const [serverSubHashes, setServerSubHashes] = useState<string[]>(
    initialSubscriptionHashes
  );
  const [diagnostics, setDiagnostics] = useState<PushDiagnostics>({
    secureContext: true,
    hasNotificationApi: false,
    hasServiceWorkerApi: false,
    hasPushManagerApi: false,
    permission: "unsupported",
    swState: "unknown",
    swScope: "—",
    localSubscriptionPresent: false,
    localEndpointHost: "—",
    vapidKeyMatch: null,
    serverSynced: null,
    lastError: null,
    lastTestSummary: null,
  });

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

  const refreshPushStatus = useCallback(
    async (options?: { fetchServer?: boolean }) => {
      const support = getBrowserSupport();
      const shouldFetchServer = options?.fetchServer !== false;

      let currentVapidKey = vapidPublicKey;
      let currentHashes = serverSubHashes;
      let currentVapidConfigured = vapidConfigured;
      let currentVapidValid = vapidKeyPairValid;
      let currentVapidIssue = vapidIssue;
      let currentPushEnabled = pushEnabled;
      let currentSubCount = activeSubCount;

      if (shouldFetchServer) {
        try {
          const res = await fetch("/api/push/subscribe", {
            method: "GET",
            cache: "no-store",
          });
          if (res.ok) {
            const data = (await res.json()) as PushStatusApiPayload;
            currentVapidKey = data.vapidPublicKey;
            currentVapidConfigured = data.vapidConfigured;
            currentVapidValid = data.vapidKeyPairValid;
            currentVapidIssue = data.vapidIssue;
            currentPushEnabled = data.pushEnabled;
            currentSubCount = data.activeSubscriptionCount;
            currentHashes = data.subscriptions.map((s) => s.endpoint_hash);

            setVapidPublicKey(currentVapidKey);
            setVapidConfigured(currentVapidConfigured);
            setVapidKeyPairValid(currentVapidValid);
            setVapidIssue(currentVapidIssue);
            setPushEnabled(currentPushEnabled);
            setActiveSubCount(currentSubCount);
            setServerSubHashes(currentHashes);
          }
        } catch {
          // Keep SSR values if offline or request fails transiently
        }
      }

      if (!support.supported) {
        setPushStatus("not_supported");
        setDiagnostics((prev) => ({
          ...prev,
          secureContext: support.secureContext,
          hasNotificationApi: support.hasNotificationApi,
          hasServiceWorkerApi: support.hasServiceWorkerApi,
          hasPushManagerApi: support.hasPushManagerApi,
          permission: support.hasNotificationApi
            ? Notification.permission
            : "unsupported",
          swState: "unavailable",
          swScope: "—",
          localSubscriptionPresent: false,
          localEndpointHost: "—",
          vapidKeyMatch: null,
          serverSynced: null,
        }));
        return;
      }

      const permission = Notification.permission;
      let swState = "not_registered";
      let swScope = "—";
      let localSub: PushSubscription | null = null;
      let vapidKeyMatch: boolean | null = null;
      let serverSynced: boolean | null = null;
      let statusError: string | null = null;

      try {
        const reg = await navigator.serviceWorker.getRegistration("/");
        if (reg) {
          swScope = reg.scope;
          swState = reg.active
            ? `active (${reg.active.state})`
            : reg.installing
              ? "installing"
              : reg.waiting
                ? "waiting"
                : "registered";
          localSub = await reg.pushManager.getSubscription();
        }
      } catch (err) {
        statusError =
          err instanceof Error
            ? err.message
            : "Could not inspect service worker registration.";
      }

      if (localSub) {
        if (currentVapidKey && localSub.options?.applicationServerKey) {
          try {
            const expectedBytes = urlBase64ToUint8Array(currentVapidKey);
            const actualBytes = new Uint8Array(
              localSub.options.applicationServerKey
            );
            vapidKeyMatch = bytesEqual(actualBytes, expectedBytes);
          } catch {
            vapidKeyMatch = false;
          }
        }
        const localHash = await sha256Hex(localSub.endpoint);
        serverSynced = localHash ? currentHashes.includes(localHash) : null;
      }

      setDiagnostics((prev) => ({
        ...prev,
        secureContext: support.secureContext,
        hasNotificationApi: support.hasNotificationApi,
        hasServiceWorkerApi: support.hasServiceWorkerApi,
        hasPushManagerApi: support.hasPushManagerApi,
        permission,
        swState,
        swScope,
        localSubscriptionPresent: Boolean(localSub),
        localEndpointHost: localSub
          ? getSafeEndpointHost(localSub.endpoint)
          : "—",
        vapidKeyMatch,
        serverSynced,
        lastError: statusError,
      }));

      if (permission === "denied") {
        setPushStatus("permission_denied");
      } else if (permission === "default") {
        setPushStatus("permission_default");
      } else if (statusError) {
        setPushStatus("failed");
      } else if (
        localSub &&
        vapidKeyMatch !== false &&
        serverSynced === true
      ) {
        setPushStatus("subscribed");
      } else {
        setPushStatus("not_subscribed");
      }
    },
    [
      activeSubCount,
      pushEnabled,
      serverSubHashes,
      vapidConfigured,
      vapidIssue,
      vapidKeyPairValid,
      vapidPublicKey,
    ]
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await Promise.resolve();
      if (!cancelled) {
        await refreshPushStatus({ fetchServer: false });
      }
    })();
    return () => {
      cancelled = true;
    };
    // Run initial browser capability check on mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    setInboxError(null);
    try {
      const res = await fetch(`/api/notifications/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, snooze_minutes: 30 }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setInboxError(json.error ?? "Could not update notification.");
        return;
      }
      router.refresh();
    } catch {
      setInboxError("Network error while updating notification.");
    }
  }

  async function markAllRead() {
    setInboxError(null);
    try {
      const res = await fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_all_read" }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setInboxError(json.error ?? "Could not mark notifications as read.");
        return;
      }
      router.refresh();
    } catch {
      setInboxError("Network error while marking notifications as read.");
    }
  }

  async function handleRefreshStatusClick() {
    setRefreshingStatus(true);
    setPushBanner(null);
    try {
      await refreshPushStatus({ fetchServer: true });
    } finally {
      setRefreshingStatus(false);
    }
  }

  async function enableBrowserPush() {
    setPushBanner(null);
    const support = getBrowserSupport();
    if (!support.supported) {
      setPushStatus("not_supported");
      const reason = !support.secureContext
        ? "Web Push requires HTTPS (or localhost)."
        : "This browser does not support Notification, Service Worker, and PushManager APIs.";
      setPushBanner({ tone: "error", message: reason });
      setDiagnostics((prev) => ({
        ...prev,
        secureContext: support.secureContext,
        hasNotificationApi: support.hasNotificationApi,
        hasServiceWorkerApi: support.hasServiceWorkerApi,
        hasPushManagerApi: support.hasPushManagerApi,
        lastError: reason,
      }));
      return;
    }

    setSubscribing(true);
    setPushStatus("subscribing");

    try {
      let activeVapidKey = vapidPublicKey;
      let serverConfigured = vapidConfigured;
      let serverKeyValid = vapidKeyPairValid;
      let serverIssue = vapidIssue;

      // Refresh server VAPID status if SSR value was absent or invalid
      if (!activeVapidKey || !serverConfigured || !serverKeyValid) {
        const statusRes = await fetch("/api/push/subscribe", {
          method: "GET",
          cache: "no-store",
        });
        if (statusRes.ok) {
          const statusJson = (await statusRes.json()) as PushStatusApiPayload;
          activeVapidKey = statusJson.vapidPublicKey;
          serverConfigured = statusJson.vapidConfigured;
          serverKeyValid = statusJson.vapidKeyPairValid;
          serverIssue = statusJson.vapidIssue;
          setVapidPublicKey(activeVapidKey);
          setVapidConfigured(serverConfigured);
          setVapidKeyPairValid(serverKeyValid);
          setVapidIssue(serverIssue);
        }
      }

      if (!activeVapidKey || !serverConfigured) {
        throw new Error(
          `VAPID public key is not configured on the server (${serverIssue ?? "MISSING_PUBLIC_KEY"}). Add NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, and VAPID_SUBJECT in environment settings and redeploy.`
        );
      }
      if (!serverKeyValid) {
        throw new Error(
          `Server VAPID configuration is invalid (${serverIssue ?? "KEY_PAIR_MISMATCH"}). Verify NEXT_PUBLIC_VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY match and redeploy.`
        );
      }

      // Request notification permission strictly from the button click gesture
      const permission =
        Notification.permission === "granted"
          ? "granted"
          : await Notification.requestPermission();

      if (permission === "denied") {
        setPushStatus("permission_denied");
        const msg =
          "Notification permission is blocked in browser settings. On Android Chrome, tap the lock/tune icon in the address bar → Permissions → Notifications → Allow, then retry.";
        setPushBanner({ tone: "error", message: msg });
        setDiagnostics((prev) => ({ ...prev, permission, lastError: msg }));
        return;
      }

      if (permission !== "granted") {
        setPushStatus("permission_default");
        const msg =
          "Notification permission was dismissed. Tap Enable Browser Push again and choose Allow.";
        setPushBanner({ tone: "info", message: msg });
        setDiagnostics((prev) => ({ ...prev, permission, lastError: msg }));
        return;
      }

      const registration = await waitForServiceWorkerReady();
      const keyBytes = urlBase64ToUint8Array(activeVapidKey);

      let sub = await registration.pushManager.getSubscription();
      if (sub && sub.options?.applicationServerKey) {
        const currentKeyBytes = new Uint8Array(
          sub.options.applicationServerKey
        );
        if (!bytesEqual(currentKeyBytes, keyBytes)) {
          // Existing subscription uses a stale/different VAPID key; replace it cleanly.
          const oldEndpoint = sub.endpoint;
          await sub.unsubscribe();
          await fetch("/api/push/subscribe", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ endpoint: oldEndpoint }),
          }).catch(() => {});
          sub = null;
        }
      }

      if (!sub) {
        sub = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes,
        });
      }

      const json = sub.toJSON();
      const p256dh = json.keys?.p256dh ?? "";
      const auth = json.keys?.auth ?? "";
      if (!sub.endpoint || !p256dh || !auth) {
        throw new Error(
          "Browser returned an incomplete push subscription (missing encryption keys)."
        );
      }

      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: sub.endpoint,
          keys: { p256dh, auth },
          userAgent: navigator.userAgent.slice(0, 300),
        }),
      });

      if (!res.ok) {
        const errMsg = await parseErrorResponse(
          res,
          "Subscription registration failed."
        );
        throw new Error(errMsg);
      }

      const saved = (await res.json()) as {
        subscription: { endpoint_hash: string; endpoint_host: string };
        pushEnabled: boolean;
        activeSubscriptionCount: number;
      };

      setPushEnabled(saved.pushEnabled);
      setActiveSubCount(saved.activeSubscriptionCount);
      setServerSubHashes((prev) =>
        prev.includes(saved.subscription.endpoint_hash)
          ? prev
          : [...prev, saved.subscription.endpoint_hash]
      );
      setPushStatus("subscribed");
      setPushBanner({
        tone: "success",
        message:
          "Subscribed and synced with NYXIE. Web Push delivery is enabled for this device.",
      });
      setDiagnostics((prev) => ({
        ...prev,
        permission: "granted",
        swScope: registration.scope,
        swState: registration.active
          ? `active (${registration.active.state})`
          : "registered",
        localSubscriptionPresent: true,
        localEndpointHost: saved.subscription.endpoint_host,
        vapidKeyMatch: true,
        serverSynced: true,
        lastError: null,
      }));
      router.refresh();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Could not subscribe to Web Push.";
      setPushStatus("failed");
      setPushBanner({ tone: "error", message: msg });
      setDiagnostics((prev) => ({ ...prev, lastError: msg }));
      console.error("[push] Subscribe failed:", msg);
    } finally {
      setSubscribing(false);
    }
  }

  async function unsubscribeThisDevice() {
    setUnsubscribing(true);
    setPushBanner(null);
    try {
      let endpoint: string | null = null;
      if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration("/");
        const sub = reg ? await reg.pushManager.getSubscription() : null;
        if (sub) {
          endpoint = sub.endpoint;
          await sub.unsubscribe();
        }
      }

      if (endpoint) {
        const res = await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint }),
        });
        if (!res.ok) {
          throw new Error(
            await parseErrorResponse(res, "Server unsubscribe failed.")
          );
        }
        const data = (await res.json()) as { activeSubscriptionCount: number };
        const hash = await sha256Hex(endpoint);
        setActiveSubCount(data.activeSubscriptionCount);
        if (hash) {
          setServerSubHashes((prev) => prev.filter((h) => h !== hash));
        }
      }

      setPushStatus(
        typeof window !== "undefined" && "Notification" in window
          ? Notification.permission === "denied"
            ? "permission_denied"
            : Notification.permission === "default"
              ? "permission_default"
              : "not_subscribed"
          : "not_supported"
      );
      setPushBanner({
        tone: "info",
        message: "This device has been unsubscribed from Web Push.",
      });
      setDiagnostics((prev) => ({
        ...prev,
        localSubscriptionPresent: false,
        localEndpointHost: "—",
        vapidKeyMatch: null,
        serverSynced: false,
        lastError: null,
      }));
      router.refresh();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Could not unsubscribe this device.";
      setPushBanner({ tone: "error", message: msg });
      setDiagnostics((prev) => ({ ...prev, lastError: msg }));
    } finally {
      setUnsubscribing(false);
    }
  }

  async function sendTestNotification() {
    setTestingPush(true);
    setPushBanner(null);
    try {
      let localEndpoint: string | undefined;
      if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration("/");
        const sub = reg ? await reg.pushManager.getSubscription() : null;
        if (sub) localEndpoint = sub.endpoint;
      }

      const res = await fetch("/api/push/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "NYXIE Test Notification",
          body: "Web Push is working! Tap to open NYXIE Notifications.",
          url: "/notifications",
          ...(localEndpoint ? { endpoint: localEndpoint } : {}),
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        code?: string;
        deliveredCount?: number;
        expiredCount?: number;
        failedCount?: number;
        results?: Array<{ endpointHost: string; statusCode: number; error?: string }>;
      };

      if (!res.ok) {
        const detail = data.error ?? `Test notification failed [HTTP ${res.status}].`;
        setPushBanner({ tone: "error", message: detail });
        setDiagnostics((prev) => ({
          ...prev,
          lastError: detail,
          lastTestSummary: `Failed (HTTP ${res.status})`,
        }));
        if ((data.expiredCount ?? 0) > 0) {
          await refreshPushStatus({ fetchServer: true });
        }
        return;
      }

      const summary = `Accepted by push service for ${data.deliveredCount ?? 0} device(s)${
        data.expiredCount ? ` · removed ${data.expiredCount} expired` : ""
      }${data.failedCount ? ` · ${data.failedCount} failed` : ""}.`;
      setPushBanner({
        tone: "success",
        message: `${summary} Check your notification shade (works in background too).`,
      });
      setDiagnostics((prev) => ({
        ...prev,
        lastError: null,
        lastTestSummary: summary,
      }));
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to send test notification.";
      setPushBanner({ tone: "error", message: msg });
      setDiagnostics((prev) => ({
        ...prev,
        lastError: msg,
        lastTestSummary: "Request error",
      }));
    } finally {
      setTestingPush(false);
    }
  }

  const badge = getPushBadge(pushStatus);
  const canSendTest =
    !testingPush &&
    !subscribing &&
    (pushStatus === "subscribed" || activeSubCount > 0);
  const serverVapidBroken = !vapidConfigured || !vapidKeyPairValid;

  return (
    <div className="space-y-6">
      {/* Web Push & iOS/iPadOS Guidance */}
      <EditorialCard className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold">
                Web Push &amp; Device Delivery
              </h2>
              <Badge tone={badge.tone}>{badge.label}</Badge>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Active device subscriptions: {activeSubCount} · Push delivery:{" "}
              <strong>{pushEnabled ? "Enabled" : "Disabled"}</strong> ·
              Scheduled via server cron &amp; Cloud Firestore
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant={pushStatus === "subscribed" ? "secondary" : "primary"}
              size="sm"
              disabled={subscribing || unsubscribing || pushStatus === "not_supported"}
              onClick={enableBrowserPush}
            >
              {subscribing
                ? "Subscribing..."
                : pushStatus === "subscribed"
                  ? "Re-sync Subscription"
                  : "Enable Browser Push"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={!canSendTest}
              onClick={sendTestNotification}
            >
              {testingPush ? "Sending..." : "Test Notification"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={refreshingStatus || subscribing}
              onClick={handleRefreshStatusClick}
            >
              {refreshingStatus ? "Refreshing..." : "Refresh Status"}
            </Button>
            {diagnostics.localSubscriptionPresent ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={unsubscribing || subscribing}
                onClick={unsubscribeThisDevice}
              >
                {unsubscribing ? "Removing..." : "Unsubscribe"}
              </Button>
            ) : null}
          </div>
        </div>

        {serverVapidBroken ? (
          <StatusBanner
            tone="error"
            message={`Server VAPID configuration issue (${vapidIssue ?? "NOT_CONFIGURED"}). Ensure NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, and VAPID_SUBJECT are set on the server and redeployed.`}
          />
        ) : null}

        {pushStatus === "permission_denied" ? (
          <StatusBanner
            tone="error"
            message="Notification permission is denied in this browser. On Android Chrome, tap the icon beside the URL → Permissions → Notifications → Allow, then tap Refresh Status and Enable Browser Push."
          />
        ) : null}

        {pushStatus === "subscribed" && !pushEnabled ? (
          <StatusBanner
            tone="info"
            message="This device is subscribed, but Web Push Notifications is currently unchecked in preferences below. Enable it or click Re-sync Subscription."
          />
        ) : null}

        {diagnostics.vapidKeyMatch === false ? (
          <StatusBanner
            tone="info"
            message="This browser holds a subscription created with a different VAPID public key. Click Enable Browser Push / Re-sync to replace it cleanly."
          />
        ) : null}

        {pushBanner ? (
          <StatusBanner tone={pushBanner.tone} message={pushBanner.message} />
        ) : null}

        <details className="rounded-xl border-2 border-[var(--border-subtle)] bg-[var(--bg-cream)] px-3.5 py-2.5 text-xs">
          <summary className="cursor-pointer font-bold text-[var(--text-primary)]">
            Web Push Diagnostics
          </summary>
          <dl className="mt-2.5 grid gap-x-6 gap-y-1.5 sm:grid-cols-2 text-[var(--text-secondary)]">
            <div>
              <dt className="inline font-semibold text-[var(--text-primary)]">
                Secure context:{" "}
              </dt>
              <dd className="inline">{diagnostics.secureContext ? "Yes" : "No"}</dd>
            </div>
            <div>
              <dt className="inline font-semibold text-[var(--text-primary)]">
                Permission:{" "}
              </dt>
              <dd className="inline">{diagnostics.permission}</dd>
            </div>
            <div>
              <dt className="inline font-semibold text-[var(--text-primary)]">
                APIs (Notif / SW / Push):{" "}
              </dt>
              <dd className="inline">
                {diagnostics.hasNotificationApi ? "Yes" : "No"} /{" "}
                {diagnostics.hasServiceWorkerApi ? "Yes" : "No"} /{" "}
                {diagnostics.hasPushManagerApi ? "Yes" : "No"}
              </dd>
            </div>
            <div>
              <dt className="inline font-semibold text-[var(--text-primary)]">
                Service Worker:{" "}
              </dt>
              <dd className="inline">
                {diagnostics.swState} ({diagnostics.swScope})
              </dd>
            </div>
            <div>
              <dt className="inline font-semibold text-[var(--text-primary)]">
                Local subscription:{" "}
              </dt>
              <dd className="inline">
                {diagnostics.localSubscriptionPresent
                  ? `Yes (${diagnostics.localEndpointHost})`
                  : "No"}
              </dd>
            </div>
            <div>
              <dt className="inline font-semibold text-[var(--text-primary)]">
                VAPID key match / Server synced:{" "}
              </dt>
              <dd className="inline">
                {diagnostics.vapidKeyMatch === null
                  ? "—"
                  : diagnostics.vapidKeyMatch
                    ? "Yes"
                    : "Mismatch"}{" "}
                /{" "}
                {diagnostics.serverSynced === null
                  ? "—"
                  : diagnostics.serverSynced
                    ? "Yes"
                    : "No"}
              </dd>
            </div>
            <div>
              <dt className="inline font-semibold text-[var(--text-primary)]">
                Server VAPID:{" "}
              </dt>
              <dd className="inline">
                {vapidConfigured && vapidKeyPairValid
                  ? "Valid"
                  : vapidIssue ?? "Not configured"}
              </dd>
            </div>
            <div>
              <dt className="inline font-semibold text-[var(--text-primary)]">
                Last test result:{" "}
              </dt>
              <dd className="inline">{diagnostics.lastTestSummary ?? "—"}</dd>
            </div>
            {diagnostics.lastError ? (
              <div className="sm:col-span-2">
                <dt className="inline font-semibold text-[var(--text-primary)]">
                  Last error:{" "}
                </dt>
                <dd className="inline">{diagnostics.lastError}</dd>
              </div>
            ) : null}
          </dl>
        </details>

        <p className="text-xs text-[var(--text-muted)] leading-relaxed">
          <strong>Android Chrome:</strong> Allow notifications for Chrome or the
          installed NYXIE PWA and disable aggressive battery restrictions if
          alerts are delayed. <strong>iOS / iPadOS Note:</strong> Apple requires
          installing this PWA to your Home Screen first (Safari Share →
          &ldquo;Add to Home Screen&rdquo;, iOS 16.4+) before granting
          notification permission. Browser PWAs do not guarantee native OS
          alarm-clock wakeups under battery saver modes.
        </p>
      </EditorialCard>

      {/* Inbox List */}
      <section className="space-y-3">
        {inboxError ? <StatusBanner tone="error" message={inboxError} /> : null}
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
