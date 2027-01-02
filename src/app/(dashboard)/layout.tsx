import { AppShell } from "@/components/layout/AppShell";
import { APP_CONFIG } from "@/lib/config";
import type { CriticalAlertItem } from "@/lib/dashboard/widgets";
import { getLocalDateKey } from "@/lib/date";
import { formatMinorCurrency } from "@/lib/money";
import {
  computeBudgetSnapshot,
  listBudgets,
  listTransactions,
} from "@/modules/finance/service";
import {
  getUnreadNotificationCount,
  listNotificationHistory,
} from "@/modules/notifications/scheduler";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireAuthenticatedUser();
  const [identity, unreadNotifications, notifHistory, { budgets }, transactions] =
    await Promise.all([
      getUserIdentityBundle(user.id),
      getUnreadNotificationCount(user.id),
      listNotificationHistory(user.id),
      listBudgets(user.id),
      listTransactions(user.id),
    ]);

  const tz = identity?.preferences.timezone ?? APP_CONFIG.defaultTimezone;
  const todayLocal = getLocalDateKey(new Date(), tz);
  const nowIso = new Date().toISOString();
  const criticalAlerts: CriticalAlertItem[] = [];

  // Critical alerts remain visible independently of dashboard_widgets personalization.
  for (const b of budgets) {
    if (b.period_start <= todayLocal && b.period_end >= todayLocal) {
      const snap = computeBudgetSnapshot(b, transactions);
      if (snap.alertTriggered) {
        criticalAlerts.push({
          id: `budget-breach-${b.id}`,
          severity: snap.utilizationPct >= 100 ? "critical" : "warning",
          kind: "budget_breach",
          title:
            snap.utilizationPct >= 100
              ? `Budget exceeded: ${b.name}`
              : `Budget alert: ${b.name} (${snap.utilizationPct}%)`,
          detail: `${formatMinorCurrency(snap.actualSpendMinor, b.currency)} spent of ${formatMinorCurrency(b.total_limit_minor, b.currency)} limit.`,
          href: "/finance/budgets",
        });
      }
    }
  }

  const overdueBills = transactions.filter(
    (t) =>
      t.type === "expense" &&
      t.status === "planned" &&
      t.occurred_at < nowIso
  );
  if (overdueBills.length > 0) {
    criticalAlerts.push({
      id: "overdue-payments",
      severity: "warning",
      kind: "overdue_payment",
      title: `${overdueBills.length} overdue planned payment${overdueBills.length === 1 ? "" : "s"}`,
      detail: overdueBills
        .slice(0, 2)
        .map((t) => t.merchant_or_title)
        .join(", "),
      href: "/finance/transactions?status=planned",
    });
  }

  const highPriorityUnread = notifHistory.filter(
    (n) =>
      !n.is_read &&
      (n.category === "budget_alert" ||
        n.category === "bill" ||
        n.category === "deadline")
  );
  if (highPriorityUnread.length > 0) {
    criticalAlerts.push({
      id: "high-priority-unread",
      severity: "warning",
      kind: "notification",
      title: `${highPriorityUnread.length} high-priority unread alert${highPriorityUnread.length === 1 ? "" : "s"}`,
      detail: highPriorityUnread[0]?.title ?? "Review your inbox.",
      href: "/notifications",
    });
  }

  return (
    <AppShell
      userId={user.id}
      displayName={identity?.profile.display_name || user.email}
      avatarUrl={identity?.profile.avatar_url}
      currency={identity?.preferences.currency ?? APP_CONFIG.defaultCurrency}
      timezone={tz}
      todayLocal={todayLocal}
      enabledModules={
        identity?.preferences.enabled_modules ??
        APP_CONFIG.defaultEnabledModules
      }
      themeMode={identity?.settings.theme_mode ?? "light"}
      unreadNotifications={unreadNotifications}
      welcomeTourCompleted={Boolean(identity?.settings.welcome_tour_completed)}
      criticalAlerts={criticalAlerts}
    >
      {children}
    </AppShell>
  );
}
