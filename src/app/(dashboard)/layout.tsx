import { AppShell } from "@/components/layout/AppShell";
import { APP_CONFIG } from "@/lib/config";
import { getUnreadNotificationCount } from "@/modules/notifications/scheduler";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireAuthenticatedUser();
  const [identity, unreadNotifications] = await Promise.all([
    getUserIdentityBundle(user.id),
    getUnreadNotificationCount(user.id),
  ]);

  return (
    <AppShell
      userId={user.id}
      displayName={identity?.profile.display_name || user.email}
      avatarUrl={identity?.profile.avatar_url}
      currency={identity?.preferences.currency ?? APP_CONFIG.defaultCurrency}
      enabledModules={
        identity?.preferences.enabled_modules ??
        APP_CONFIG.defaultEnabledModules
      }
      themeMode={identity?.settings.theme_mode ?? "light"}
      unreadNotifications={unreadNotifications}
      welcomeTourCompleted={Boolean(identity?.settings.welcome_tour_completed)}
    >
      {children}
    </AppShell>
  );
}
