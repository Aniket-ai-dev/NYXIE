import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NotificationPreferencesRow } from "@/modules/notifications/types";

const mockRefresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mockRefresh }),
}));

vi.mock("@/app/(dashboard)/notifications/actions", () => ({
  saveNotificationPreferencesAction: vi.fn(async () => ({ status: "idle" })),
}));

import { NotificationsClient } from "@/app/(dashboard)/notifications/NotificationsClient";

function basePrefs(overrides?: Partial<NotificationPreferencesRow>): NotificationPreferencesRow {
  return {
    id: "pref-1",
    user_id: "user-1",
    push_enabled: false,
    in_app_enabled: true,
    quiet_hours_enabled: true,
    quiet_start_local: "22:30",
    quiet_end_local: "07:00",
    timezone: "Asia/Kolkata",
    daily_summary_enabled: true,
    daily_summary_time_local: "08:00",
    category_settings: {
      routine: true,
      task: true,
      deadline: true,
      bill: true,
      budget_alert: true,
      grocery: true,
      meal: true,
      water: true,
      habit: true,
      goal: true,
      ai_insight: false,
      daily_summary: true,
    },
    created_at: "2026-12-26T00:00:00.000Z",
    updated_at: "2026-12-26T00:00:00.000Z",
    ...overrides,
  };
}

function makeFakeVapidKey(fillByte = 0x04): string {
  const bytes = new Uint8Array(65).fill(fillByte);
  bytes[0] = 0x04;
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBuffer(base64Url: string): ArrayBuffer {
  const padded = base64Url + "=".repeat((4 - (base64Url.length % 4)) % 4);
  const raw = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  const buf = new ArrayBuffer(raw.length);
  const arr = new Uint8Array(buf);
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return buf;
}

describe("NotificationsClient Web Push states and flows", () => {
  const originalNotification = globalThis.Notification;
  const originalPushManager = (globalThis as { PushManager?: unknown }).PushManager;
  const originalServiceWorker = navigator.serviceWorker;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    mockRefresh.mockReset();
    Object.defineProperty(window, "isSecureContext", {
      value: true,
      configurable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, "Notification", {
      value: originalNotification,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, "PushManager", {
      value: originalPushManager,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(navigator, "serviceWorker", {
      value: originalServiceWorker,
      configurable: true,
    });
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("shows Not supported when PushManager is unavailable", async () => {
    Object.defineProperty(globalThis, "Notification", {
      value: { permission: "default", requestPermission: vi.fn() },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, "PushManager", {
      value: undefined,
      configurable: true,
      writable: true,
    });

    render(
      <NotificationsClient
        notifications={[]}
        preferences={basePrefs()}
        vapidPublicKey={makeFakeVapidKey(1)}
        pushSubscriptionCount={0}
      />
    );

    expect(await screen.findByText("Not supported")).toBeInTheDocument();
  });

  it("shows Permission not granted when Notification.permission is denied", async () => {
    Object.defineProperty(globalThis, "Notification", {
      value: { permission: "denied", requestPermission: vi.fn() },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, "PushManager", {
      value: function MockPushManager() {},
      configurable: true,
      writable: true,
    });
    Object.defineProperty(navigator, "serviceWorker", {
      value: {
        getRegistration: vi.fn(async () => undefined),
        register: vi.fn(),
        ready: Promise.resolve({}),
      },
      configurable: true,
    });

    render(
      <NotificationsClient
        notifications={[]}
        preferences={basePrefs()}
        vapidPublicKey={makeFakeVapidKey(2)}
        pushSubscriptionCount={0}
      />
    );

    expect(await screen.findByText("Permission not granted")).toBeInTheDocument();
    expect(
      screen.getByText(/Notification permission is denied/i)
    ).toBeInTheDocument();
  });

  it("subscribes cleanly, passes userVisibleOnly: true, enables push_enabled, and sends test notification", async () => {
    const vapidKey = makeFakeVapidKey(3);
    const requestPermission = vi.fn(async () => "granted" as NotificationPermission);
    const mockSub = {
      endpoint: "https://fcm.googleapis.com/fcm/send/sub-abc",
      options: { applicationServerKey: base64UrlToBuffer(vapidKey) },
      toJSON: () => ({
        endpoint: "https://fcm.googleapis.com/fcm/send/sub-abc",
        keys: { p256dh: "p256dh-val", auth: "auth-val" },
      }),
      unsubscribe: vi.fn(async () => true),
    };
    const subscribe = vi.fn(async () => mockSub);
    const getSubscription = vi.fn<() => Promise<typeof mockSub | null>>(
      async () => null
    );
    const registration = {
      scope: "/",
      active: { state: "activated" },
      update: vi.fn(async () => undefined),
      pushManager: { getSubscription, subscribe },
    };

    Object.defineProperty(globalThis, "Notification", {
      value: { permission: "default", requestPermission },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, "PushManager", {
      value: function MockPushManager() {},
      configurable: true,
      writable: true,
    });
    Object.defineProperty(navigator, "serviceWorker", {
      value: {
        getRegistration: vi.fn(async () => registration),
        register: vi.fn(async () => registration),
        ready: Promise.resolve(registration),
      },
      configurable: true,
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/push/subscribe" && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            subscription: {
              endpoint_hash: "a".repeat(64),
              endpoint_host: "fcm.googleapis.com",
            },
            pushEnabled: true,
            activeSubscriptionCount: 1,
          }),
          { status: 201 }
        );
      }
      if (url === "/api/push/test" && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            ok: true,
            deliveredCount: 1,
            expiredCount: 0,
            failedCount: 0,
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });
    globalThis.fetch = fetchMock as typeof fetch;

    render(
      <NotificationsClient
        notifications={[]}
        preferences={basePrefs({ push_enabled: false })}
        vapidPublicKey={vapidKey}
        pushSubscriptionCount={0}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Enable Browser Push" }));

    await waitFor(() => {
      expect(screen.getByText("Subscribed")).toBeInTheDocument();
    });
    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(subscribe).toHaveBeenCalledWith(
      expect.objectContaining({ userVisibleOnly: true })
    );
    expect(screen.getByLabelText("Web Push Notifications")).toBeChecked();

    // Update getSubscription mock so test push passes endpoint
    getSubscription.mockResolvedValue(mockSub);
    fireEvent.click(screen.getByRole("button", { name: "Test Notification" }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(
        /Accepted by push service for 1 device/i
      );
    });
  });

  it("replaces an existing subscription when VAPID key mismatches and surfaces backend errors", async () => {
    const oldKey = makeFakeVapidKey(5);
    const newKey = makeFakeVapidKey(9);
    const oldUnsub = vi.fn(async () => true);
    const oldSub = {
      endpoint: "https://fcm.googleapis.com/fcm/send/old-sub",
      options: { applicationServerKey: base64UrlToBuffer(oldKey) },
      toJSON: () => ({}),
      unsubscribe: oldUnsub,
    };
    const newSub = {
      endpoint: "https://fcm.googleapis.com/fcm/send/new-sub",
      options: { applicationServerKey: base64UrlToBuffer(newKey) },
      toJSON: () => ({
        endpoint: "https://fcm.googleapis.com/fcm/send/new-sub",
        keys: { p256dh: "p256dh-new", auth: "auth-new" },
      }),
      unsubscribe: vi.fn(async () => true),
    };
    const subscribe = vi.fn(async () => newSub);
    const registration = {
      scope: "/",
      active: { state: "activated" },
      update: vi.fn(async () => undefined),
      pushManager: {
        getSubscription: vi.fn(async () => oldSub),
        subscribe,
      },
    };

    Object.defineProperty(globalThis, "Notification", {
      value: { permission: "granted", requestPermission: vi.fn(async () => "granted") },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, "PushManager", {
      value: function MockPushManager() {},
      configurable: true,
      writable: true,
    });
    Object.defineProperty(navigator, "serviceWorker", {
      value: {
        getRegistration: vi.fn(async () => registration),
        register: vi.fn(async () => registration),
        ready: Promise.resolve(registration),
      },
      configurable: true,
    });

    const consoleErr = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === "/api/push/subscribe" && init?.method === "POST") {
        return new Response(
          JSON.stringify({ error: "Database temporarily unavailable.", code: "DB_DOWN" }),
          { status: 503 }
        );
      }
      return new Response(JSON.stringify({ unsubscribed: true, activeSubscriptionCount: 0 }), {
        status: 200,
      });
    });
    globalThis.fetch = fetchMock as typeof fetch;

    render(
      <NotificationsClient
        notifications={[]}
        preferences={basePrefs()}
        vapidPublicKey={newKey}
        pushSubscriptionCount={0}
      />
    );

    await screen.findByText(/different VAPID public key/i);
    fireEvent.click(screen.getByRole("button", { name: "Enable Browser Push" }));

    await waitFor(() => {
      expect(screen.getByText("Subscription failed")).toBeInTheDocument();
    });
    expect(oldUnsub).toHaveBeenCalledTimes(1);
    expect(subscribe).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert")).toHaveTextContent(
      /Database temporarily unavailable.*DB_DOWN.*503/i
    );
    consoleErr.mockRestore();
  });

  it("shows clear error when server VAPID key is missing", async () => {
    Object.defineProperty(globalThis, "Notification", {
      value: { permission: "default", requestPermission: vi.fn() },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, "PushManager", {
      value: function MockPushManager() {},
      configurable: true,
      writable: true,
    });
    Object.defineProperty(navigator, "serviceWorker", {
      value: {
        getRegistration: vi.fn(async () => undefined),
        register: vi.fn(),
        ready: Promise.resolve({}),
      },
      configurable: true,
    });

    const consoleErr = vi.spyOn(console, "error").mockImplementation(() => {});
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          vapidPublicKey: "",
          vapidConfigured: false,
          vapidKeyPairValid: false,
          vapidIssue: "MISSING_PUBLIC_KEY",
          pushEnabled: false,
          activeSubscriptionCount: 0,
          subscriptions: [],
        }),
        { status: 200 }
      )
    ) as typeof fetch;

    render(
      <NotificationsClient
        notifications={[]}
        preferences={basePrefs()}
        vapidPublicKey=""
        vapidConfigured={false}
        vapidKeyPairValid={false}
        vapidIssue="MISSING_PUBLIC_KEY"
        pushSubscriptionCount={0}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Enable Browser Push" }));

    await waitFor(() => {
      expect(screen.getByText("Subscription failed")).toBeInTheDocument();
    });
    const alerts = screen.getAllByRole("alert");
    expect(
      alerts.some((el) =>
        /VAPID public key is not configured on the server/i.test(
          el.textContent ?? ""
        )
      )
    ).toBe(true);
    consoleErr.mockRestore();
  });
});
