import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { recordAuditLog } from "@/lib/security/audit";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { getVapidStatus } from "@/modules/notifications/push";
import {
  pushSubscribeSchema,
  pushUnsubscribeSchema,
} from "@/modules/notifications/schema";
import {
  deactivatePushSubscription,
  getNotificationPreferences,
  listPushSubscriptions,
  maskPushSubscription,
  registerPushSubscription,
} from "@/modules/notifications/scheduler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "push_status",
      limit: 30,
      windowMs: 60_000,
    });
    const [subscriptions, preferences] = await Promise.all([
      listPushSubscriptions(user.id),
      getNotificationPreferences(user.id),
    ]);
    const vapid = getVapidStatus();

    return NextResponse.json({
      vapidPublicKey: vapid.publicKey,
      vapidConfigured: vapid.configured,
      vapidKeyPairValid: vapid.keyPairValid,
      vapidIssue: vapid.issue,
      pushEnabled: preferences.push_enabled,
      activeSubscriptionCount: subscriptions.length,
      subscriptions: subscriptions.map(maskPushSubscription),
    });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "push_subscribe",
      limit: 20,
      windowMs: 60_000,
    });
    const body = await request.json();
    const parsed = pushSubscribeSchema.parse(body);
    const subscription = await registerPushSubscription(
      user.id,
      {
        endpoint: parsed.endpoint,
        p256dh: parsed.keys.p256dh,
        auth: parsed.keys.auth,
        userAgent: parsed.userAgent ?? request.headers.get("user-agent") ?? "",
      },
      { enablePushPreference: true }
    );
    const [subscriptions, preferences] = await Promise.all([
      listPushSubscriptions(user.id),
      getNotificationPreferences(user.id),
    ]);
    const masked = maskPushSubscription(subscription);

    await recordAuditLog({
      userId: user.id,
      action: "notifications.push_subscribed",
      entityType: "push_subscription",
      entityId: masked.id,
      metadata: { endpointHost: masked.endpoint_host },
    });

    return NextResponse.json(
      {
        subscription: masked,
        pushEnabled: preferences.push_enabled,
        activeSubscriptionCount: subscriptions.length,
      },
      { status: 201 }
    );
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "push_unsubscribe",
      limit: 20,
      windowMs: 60_000,
    });
    const body = await request.json();
    const parsed = pushUnsubscribeSchema.parse(body);
    const unsubscribed = await deactivatePushSubscription(
      user.id,
      parsed.endpoint
    );
    const subscriptions = await listPushSubscriptions(user.id);

    await recordAuditLog({
      userId: user.id,
      action: "notifications.push_unsubscribed",
      entityType: "push_subscription",
      metadata: { unsubscribed },
    });

    return NextResponse.json({
      unsubscribed,
      activeSubscriptionCount: subscriptions.length,
    });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
