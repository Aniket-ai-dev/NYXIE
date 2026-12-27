import { getCurrentEpochMs } from "@/lib/date";
import { listTasks } from "@/modules/routine/service";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";
import { TasksClient } from "./TasksClient";

export default async function TasksPage() {
  const user = await requireAuthenticatedUser();
  const [identity, tasks] = await Promise.all([
    getUserIdentityBundle(user.id),
    listTasks(user.id),
  ]);

  const tz = identity?.preferences.timezone ?? "Asia/Kolkata";
  const initialNowMs = getCurrentEpochMs();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Task Manager</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Manage deadlines, snoozes, and recurring schedules in {tz}.
        </p>
      </div>
      <TasksClient timezone={tz} tasks={tasks} initialNowMs={initialNowMs} />
    </div>
  );
}
