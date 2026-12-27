import { sendNotification, setVapidDetails } from "web-push";
import { getServerEnv } from "@/lib/env";
import type { PushSubscriptionRow } from "./types";

let vapidInitialized = false;

export function isVapidConfigured(): boolean {
  const { vapidPublicKey, vapidPrivateKey, vapidSubject } = getServerEnv();
  return Boolean(vapidPublicKey && vapidPrivateKey && vapidSubject);
}

function ensureVapidConfigured(): boolean {
  if (!isVapidConfigured()) return false;
  if (!vapidInitialized) {
    const { vapidPublicKey, vapidPrivateKey, vapidSubject } = getServerEnv();
    setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
    vapidInitialized = true;
  }
  return true;
}

export async function sendWebPushNotification(
  subscription: PushSubscriptionRow,
  payload: { title: string; body: string; url?: string; tag?: string }
): Promise<{ delivered: boolean; gone: boolean; error?: string }> {
  if (!ensureVapidConfigured()) {
    return { delivered: false, gone: false, error: "VAPID_NOT_CONFIGURED" };
  }

  try {
    await sendNotification(
      {
        endpoint: subscription.endpoint,
        keys: {
          p256dh: subscription.p256dh,
          auth: subscription.auth,
        },
      },
      JSON.stringify({
        title: payload.title,
        body: payload.body,
        url: payload.url ?? "/notifications",
        tag: payload.tag ?? "lifeos-notification",
      })
    );
    return { delivered: true, gone: false };
  } catch (err: unknown) {
    const statusCode =
      typeof err === "object" && err !== null && "statusCode" in err
        ? Number((err as { statusCode: number }).statusCode)
        : 0;
    if (statusCode === 404 || statusCode === 410) {
      return { delivered: false, gone: true, error: "SUBSCRIPTION_EXPIRED" };
    }
    return {
      delivered: false,
      gone: false,
      error: err instanceof Error ? err.message : "PUSH_FAILED",
    };
  }
}
