import { getCurrentEpochMs } from "@/lib/date";
import { listReminders } from "@/modules/routine/service";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";
import { RemindersClient } from "./RemindersClient";

export default async function RemindersPage() {
  const user = await requireAuthenticatedUser();
  const [identity, reminders] = await Promise.all([
    getUserIdentityBundle(user.id),
    listReminders(user.id),
  ]);

  const tz = identity?.preferences.timezone ?? "Asia/Kolkata";
  const initialNowMs = getCurrentEpochMs();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Reminders</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Timezone-aware alerts across routines, bills, groceries, habits, and
          goals.
        </p>
      </div>
      <RemindersClient
        timezone={tz}
        reminders={reminders}
        initialNowMs={initialNowMs}
      />
    </div>
  );
}
