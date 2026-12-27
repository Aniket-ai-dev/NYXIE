import { getLocalDateKey } from "@/lib/date";
import { listHabitsWithLogs } from "@/modules/habits/service";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";
import { HabitsClient } from "./HabitsClient";

export default async function HabitsPage() {
  const user = await requireAuthenticatedUser();
  const [identity, { habits, logsByHabit }] = await Promise.all([
    getUserIdentityBundle(user.id),
    listHabitsWithLogs(user.id),
  ]);

  const tz = identity?.preferences.timezone ?? "Asia/Kolkata";
  const todayLocalDate = getLocalDateKey(new Date(), tz);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Habit Tracker</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Track streaks across yes/no, numeric, and timed daily habits (
          {todayLocalDate}).
        </p>
      </div>
      <HabitsClient
        timezone={tz}
        todayLocalDate={todayLocalDate}
        habits={habits}
        logsByHabit={logsByHabit}
      />
    </div>
  );
}
