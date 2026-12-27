import { listGoalsWithMilestones } from "@/modules/goals/service";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { GoalsClient } from "./GoalsClient";

export default async function GoalsPage() {
  const user = await requireAuthenticatedUser();
  const { goals, milestonesByGoal } = await listGoalsWithMilestones(user.id);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
          Personal Goals
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Track multi-domain objectives and milestone completion.
        </p>
      </div>
      <GoalsClient goals={goals} milestonesByGoal={milestonesByGoal} />
    </div>
  );
}
