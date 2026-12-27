import { buildUnifiedTimelineItems } from "@/components/dashboard/timeline-mapper";
import {
  formatUtcInUserTz,
  getLocalDateKey,
  localDateTimeToUtcIso,
} from "@/lib/date";
import { listRecurringTransactions } from "@/modules/finance/service";
import {
  listReminders,
  listRoutines,
  listTasks,
} from "@/modules/routine/service";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";
import { CalendarClient } from "./CalendarClient";

export default async function CalendarPage() {
  const user = await requireAuthenticatedUser();
  const [
    identity,
    tasks,
    { routines, itemsByRoutine },
    reminders,
    recurringBills,
  ] = await Promise.all([
    getUserIdentityBundle(user.id),
    listTasks(user.id),
    listRoutines(user.id),
    listReminders(user.id),
    listRecurringTransactions(user.id),
  ]);

  const tz = identity?.preferences.timezone ?? "Asia/Kolkata";
  const now = new Date();
  const todayLocal = getLocalDateKey(now, tz);
  const currentMonth = formatUtcInUserTz(now, tz, "yyyy-MM");
  const [year, month] = currentMonth.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const windowStartUtc = localDateTimeToUtcIso(`${currentMonth}-01`, "00:00", tz);
  const windowEndUtc = localDateTimeToUtcIso(
    `${currentMonth}-${String(lastDay).padStart(2, "0")}`,
    "23:59",
    tz
  );

  const items = buildUnifiedTimelineItems({
    timezone: tz,
    todayLocal,
    tasks,
    routines,
    itemsByRoutine,
    reminders,
    recurringBills,
    windowStartUtc,
    windowEndUtc,
    windowAnchorMonth: currentMonth,
  });

  const archivedCount = tasks.filter((t) => t.status === "archived").length;
  const completedCount = tasks.filter((t) => t.status === "completed").length;

  return (
    <div className="space-y-4">
      <div className="rounded-[20px] border-2 border-[var(--border-ink)] bg-[var(--surface-card)] px-5 py-4 text-[var(--text-primary)] shadow-[3px_3px_0_var(--shadow-ink)]">
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
          Calendar
        </h1>
        <p className="mt-1 text-xs sm:text-sm font-medium text-[var(--text-secondary)]">
          Unified timeline of tasks, recurring routines, bills, and reminders in{" "}
          {tz}.
        </p>
      </div>
      <CalendarClient
        timezone={tz}
        displayName={identity?.profile.display_name || user.email}
        todayLocal={todayLocal}
        items={items}
        archivedCount={archivedCount}
        completedCount={completedCount}
      />
    </div>
  );
}
