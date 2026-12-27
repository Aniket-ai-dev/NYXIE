import Link from "next/link";
import { EditorialCard } from "@/components/ui/primitives";
import { formatUtcInUserTz } from "@/lib/date";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";
import { ProfileActionsClient } from "./ProfileActionsClient";

export default async function ProfilePage() {
  const user = await requireAuthenticatedUser();
  const identity = await getUserIdentityBundle(user.id);
  const tz = identity?.preferences.timezone ?? "Asia/Kolkata";
  const memberSince = identity?.profile.created_at
    ? formatUtcInUserTz(identity.profile.created_at, tz, "dd MMM yyyy")
    : "Today";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Profile & Privacy</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Export your data anytime or manage account access.
          </p>
        </div>
        <Link
          href="/settings"
          className="inline-flex min-h-[42px] w-full sm:w-auto items-center justify-center rounded-xl border-2 border-[#111111] bg-[#87CEEB] px-4 text-sm font-bold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#69D2E7]"
        >
          Edit Preferences
        </Link>
      </div>

      <ProfileActionsClient
        email={user.email}
        displayName={identity?.profile.display_name || user.email}
        avatarUrl={identity?.profile.avatar_url}
        memberSince={memberSince}
      />

      <EditorialCard>
        <h2 className="text-lg font-semibold">Recent Security Audit Events</h2>
        {identity?.recentAuditLogs.length ? (
          <ul className="mt-4 divide-y divide-[var(--border-subtle)] text-sm">
            {identity.recentAuditLogs.slice(0, 10).map((log) => (
              <li
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <span className="font-medium">{log.action}</span>
                <span className="text-xs text-[var(--text-muted)] tabular-nums">
                  {formatUtcInUserTz(log.created_at, tz)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-[var(--text-secondary)]">
            No audit events recorded yet.
          </p>
        )}
      </EditorialCard>
    </div>
  );
}
