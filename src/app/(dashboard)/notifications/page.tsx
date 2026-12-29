import { getVapidStatus } from "@/modules/notifications/push";
import {
  getNotificationPreferences,
  hashEndpoint,
  listNotificationHistory,
  listPushSubscriptions,
} from "@/modules/notifications/scheduler";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { NotificationsClient } from "./NotificationsClient";

export const dynamic = "force-dynamic";

export default async function NotificationCenterPage() {
  const user = await requireAuthenticatedUser();
  const [notifications, preferences, subscriptions] = await Promise.all([
    listNotificationHistory(user.id),
    getNotificationPreferences(user.id),
    listPushSubscriptions(user.id),
  ]);
  const vapid = getVapidStatus();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
          Notification Center
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Manage alerts, snoozes, quiet hours, and Web Push delivery.
        </p>
      </div>
      <NotificationsClient
        notifications={notifications}
        preferences={preferences}
        vapidPublicKey={vapid.publicKey}
        vapidConfigured={vapid.configured}
        vapidKeyPairValid={vapid.keyPairValid}
        vapidIssue={vapid.issue}
        pushSubscriptionCount={subscriptions.length}
        initialSubscriptionHashes={subscriptions.map((s) =>
          hashEndpoint(s.endpoint)
        )}
      />
    </div>
  );
}
