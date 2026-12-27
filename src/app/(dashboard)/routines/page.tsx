import { getLocalDateKey } from "@/lib/date";
import { listRoutines } from "@/modules/routine/service";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";
import { RoutinesClient } from "./RoutinesClient";

export default async function RoutinesPage() {
  const user = await requireAuthenticatedUser();
  const [identity, { routines, itemsByRoutine }] = await Promise.all([
    getUserIdentityBundle(user.id),
    listRoutines(user.id),
  ]);

  const tz = identity?.preferences.timezone ?? "Asia/Kolkata";
  const todayLocalDate = getLocalDateKey(new Date(), tz);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Daily Routines</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Timezone-locked RFC 5545 schedules for {todayLocalDate} ({tz}).
        </p>
      </div>
      <RoutinesClient
        timezone={tz}
        todayLocalDate={todayLocalDate}
        routines={routines}
        itemsByRoutine={itemsByRoutine}
      />
    </div>
  );
}
