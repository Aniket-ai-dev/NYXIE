import { NextRequest, NextResponse } from "next/server";
import type { CommandPaletteSearchItem } from "@/lib/command-palette/search";
import { APP_CONFIG } from "@/lib/config";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { listBudgets } from "@/modules/finance/service";
import { listGoalsWithMilestones } from "@/modules/goals/service";
import { listHabitsWithLogs } from "@/modules/habits/service";
import {
  listReminders,
  listRoutines,
  listTasks,
} from "@/modules/routine/service";
import { getUserIdentityBundle } from "@/services/database/identity";

const PER_TYPE_CAP = 40;

/**
 * Privacy-scoped lightweight Command Palette search index.
 * Strictly excludes transaction notes, future_letters, BYOK credentials,
 * audit logs, and raw message histories.
 */
export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "command-palette:search",
      limit: 60,
      windowMs: 60_000,
    });

    const identity = await getUserIdentityBundle(user.id);
    const enabled =
      identity?.preferences.enabled_modules ?? APP_CONFIG.defaultEnabledModules;

    const [tasks, { routines }, reminders, { habits }, { goals }, { budgets }] =
      await Promise.all([
        enabled.routine ? listTasks(user.id) : Promise.resolve([]),
        enabled.routine
          ? listRoutines(user.id)
          : Promise.resolve({ routines: [] }),
        listReminders(user.id),
        enabled.habits
          ? listHabitsWithLogs(user.id)
          : Promise.resolve({ habits: [] }),
        enabled.goals
          ? listGoalsWithMilestones(user.id)
          : Promise.resolve({ goals: [] }),
        enabled.finance
          ? listBudgets(user.id)
          : Promise.resolve({ budgets: [] }),
      ]);

    const items: CommandPaletteSearchItem[] = [];

    for (const t of tasks
      .filter((x) => x.status !== "archived")
      .slice(0, PER_TYPE_CAP)) {
      items.push({
        id: `task:${t.id}`,
        entityType: "task",
        title: t.title,
        subtitle: `${t.category} · ${t.priority}`,
        href: "/tasks",
        moduleKey: "routine",
        badge: "Task",
      });
    }

    for (const r of routines
      .filter((x) => !x.is_template)
      .slice(0, PER_TYPE_CAP)) {
      items.push({
        id: `routine:${r.id}`,
        entityType: "routine",
        title: r.title,
        subtitle: `At ${r.start_time_local}${r.is_paused ? " · Paused" : ""}`,
        href: "/routines",
        moduleKey: "routine",
        badge: "Routine",
      });
    }

    for (const rem of reminders
      .filter((x) => x.status !== "dismissed")
      .slice(0, PER_TYPE_CAP)) {
      items.push({
        id: `reminder:${rem.id}`,
        entityType: "reminder",
        title: rem.title,
        subtitle: rem.category.replace("_", " "),
        href: "/reminders",
        badge: "Reminder",
      });
    }

    for (const h of habits
      .filter((x) => !x.is_archived)
      .slice(0, PER_TYPE_CAP)) {
      items.push({
        id: `habit:${h.id}`,
        entityType: "habit",
        title: h.title,
        subtitle: `${h.target_value} ${h.unit_label}`,
        href: "/habits",
        moduleKey: "habits",
        badge: "Habit",
      });
    }

    for (const g of goals
      .filter((x) => x.status !== "archived")
      .slice(0, PER_TYPE_CAP)) {
      items.push({
        id: `goal:${g.id}`,
        entityType: "goal",
        title: g.title,
        subtitle: `${g.category} · ${g.status}`,
        href: "/goals",
        moduleKey: "goals",
        badge: "Goal",
      });
    }

    for (const b of budgets.slice(0, PER_TYPE_CAP)) {
      items.push({
        id: `budget:${b.id}`,
        entityType: "budget",
        title: b.name,
        subtitle: `${b.currency} · ${b.period_type}`,
        href: "/finance/budgets",
        moduleKey: "finance",
        badge: "Budget",
      });
    }

    return NextResponse.json(
      { items },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
