import Link from "next/link";
import { EditorialCard, StripedProgressBar } from "@/components/ui/primitives";
import { getLocalDateKey } from "@/lib/date";
import { listGoalsWithMilestones } from "@/modules/goals/service";
import { listTasks } from "@/modules/routine/service";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export default async function AnnualPlannerPage() {
  const user = await requireAuthenticatedUser();
  const [identity, { goals }, tasks] = await Promise.all([
    getUserIdentityBundle(user.id),
    listGoalsWithMilestones(user.id),
    listTasks(user.id),
  ]);
  const tz = identity?.preferences.timezone ?? "Asia/Kolkata";
  const todayLocal = getLocalDateKey(new Date(), tz);
  const year = Number(todayLocal.slice(0, 4));

  const quarters = [
    { label: "Q1 (Jan–Mar)", months: [0, 1, 2] },
    { label: "Q2 (Apr–Jun)", months: [3, 4, 5] },
    { label: "Q3 (Jul–Sep)", months: [6, 7, 8] },
    { label: "Q4 (Oct–Dec)", months: [9, 10, 11] },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            {year} Annual Planner
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Twelve-month overview and quarterly roadmap grounded in your saved goals and tasks.
          </p>
        </div>
        <Link
          href="/life"
          className="inline-flex min-h-[40px] items-center rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-card)] px-4 text-xs font-extrabold hover:bg-[#FDFD96] hover:text-[#111111]"
        >
          ← Back to Life Hub
        </Link>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {quarters.map((q) => {
          const qGoals = goals.filter((g) => {
            if (!g.deadline || !g.deadline.startsWith(`${year}-`)) return false;
            const mIdx = Number(g.deadline.slice(5, 7)) - 1;
            return q.months.includes(mIdx);
          });
          return (
            <EditorialCard key={q.label} className="space-y-3">
              <h2 className="text-lg font-extrabold">{q.label}</h2>
              <div className="grid grid-cols-3 gap-2 text-xs">
                {q.months.map((mIdx) => {
                  const mm = String(mIdx + 1).padStart(2, "0");
                  const prefix = `${year}-${mm}`;
                  const done = tasks.filter(
                    (t) =>
                      t.status === "completed" &&
                      t.completed_at?.slice(0, 7) === prefix
                  ).length;
                  const dueGoals = goals.filter((g) =>
                    g.deadline?.startsWith(prefix)
                  ).length;
                  return (
                    <div
                      key={prefix}
                      className="rounded-xl border border-[var(--border-ink)] bg-[var(--surface-elevated)] p-2.5"
                    >
                      <p className="font-extrabold">{MONTHS[mIdx]?.slice(0, 3)}</p>
                      <p className="mt-1 text-[11px] tabular-nums text-[var(--text-secondary)]">
                        {done} done · {dueGoals} goal(s)
                      </p>
                    </div>
                  );
                })}
              </div>
              {qGoals.length > 0 ? (
                <ul className="space-y-2 text-xs pt-1">
                  {qGoals.map((g) => {
                    const pct =
                      g.target_value > 0
                        ? Math.min(100, Math.round((g.current_value * 100) / g.target_value))
                        : 0;
                    return (
                      <li key={g.id} className="space-y-1">
                        <div className="flex justify-between font-bold">
                          <span className="truncate">{g.title}</span>
                          <span className="tabular-nums">{pct}%</span>
                        </div>
                        <StripedProgressBar valuePct={pct} showLabel={false} />
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-xs text-[var(--text-muted)]">
                  No goals with deadlines in {q.label}.{" "}
                  <Link href="/goals" className="underline font-bold">
                    Add goal →
                  </Link>
                </p>
              )}
            </EditorialCard>
          );
        })}
      </div>
    </div>
  );
}
