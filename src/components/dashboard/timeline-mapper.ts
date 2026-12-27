import type { PastelTone } from "@/components/ui/primitives";
import { formatUtcInUserTz, localDateTimeToUtcIso } from "@/lib/date";
import { formatMinorCurrency } from "@/lib/money";
import type { RecurringTransactionRow } from "@/modules/finance/types";
import { expandRRuleInWindow } from "@/modules/routine/rrule";
import type {
  ReminderRow,
  RoutineItemRow,
  RoutineRow,
  TaskRow,
} from "@/modules/routine/types";
import type { TimelineItem } from "./types";

function addMinutesToHm(hhmm: string, minutes: number): string {
  const [hStr, mStr] = hhmm.split(":");
  const total = (Number(hStr) || 9) * 60 + (Number(mStr) || 0) + minutes;
  const clamped = Math.max(0, Math.min(23 * 60 + 59, total));
  const hh = String(Math.floor(clamped / 60)).padStart(2, "0");
  const mm = String(clamped % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

function resolveTaskTone(task: TaskRow): PastelTone {
  if (task.color_tag) return task.color_tag;
  if (task.status === "completed") return "mint";
  if (task.priority === "urgent") return "salmon";
  if (task.priority === "high") return "pink";
  if (task.priority === "medium") return "blue";
  return "yellow";
}

export function buildUnifiedTimelineItems(input: {
  timezone: string;
  todayLocal: string;
  tasks: TaskRow[];
  routines: RoutineRow[];
  itemsByRoutine: Record<string, RoutineItemRow[]>;
  reminders: ReminderRow[];
  recurringBills: RecurringTransactionRow[];
  windowStartUtc: string;
  windowEndUtc: string;
  windowAnchorMonth: string;
}): TimelineItem[] {
  const {
    timezone,
    todayLocal,
    tasks,
    routines,
    itemsByRoutine,
    reminders,
    recurringBills,
    windowStartUtc,
    windowEndUtc,
    windowAnchorMonth,
  } = input;

  const items: TimelineItem[] = [];

  for (const task of tasks) {
    const anchorIso = task.start_at ?? task.due_at;
    const localDate = anchorIso
      ? formatUtcInUserTz(anchorIso, timezone, "yyyy-MM-dd")
      : todayLocal;
    const startTime = anchorIso
      ? formatUtcInUserTz(anchorIso, timezone, "HH:mm")
      : "09:30";
    const mins = task.estimated_minutes ?? 45;
    const endTime = task.end_at
      ? formatUtcInUserTz(task.end_at, timezone, "HH:mm")
      : addMinutesToHm(startTime, mins);

    items.push({
      id: `task-${task.id}`,
      sourceId: task.id,
      kind: "task",
      title: task.title,
      localDate,
      startTime,
      endTime,
      durationMinutes: mins,
      category: task.category,
      priority: task.priority,
      status: task.status,
      colorTone: resolveTaskTone(task),
      checklist: task.checklist,
      href: "/tasks",
      targetIso: anchorIso ?? undefined,
    });
  }

  for (const routine of routines) {
    if (routine.is_paused || routine.is_template) continue;
    const steps = itemsByRoutine[routine.id] ?? [];
    const totalMins = steps.reduce((acc, s) => acc + (s.duration_minutes || 15), 0) || 45;
    try {
      const anchor = localDateTimeToUtcIso(
        `${windowAnchorMonth}-01`,
        routine.start_time_local,
        routine.timezone
      );
      const hits = expandRRuleInWindow({
        rruleText: routine.rrule_text,
        anchorStartUtc: anchor,
        timezone: routine.timezone,
        windowStartUtc,
        windowEndUtc,
        maxOccurrences: 35,
      });

      for (const hit of hits) {
        items.push({
          id: `routine-${routine.id}-${hit.localDate}`,
          sourceId: routine.id,
          kind: "routine",
          title: routine.title,
          localDate: hit.localDate,
          startTime: hit.localTime,
          endTime: addMinutesToHm(hit.localTime, totalMins),
          durationMinutes: totalMins,
          category: "Routine",
          priority: "medium",
          status: "active",
          colorTone: "lavender",
          subtitle: steps.length ? `${steps.length} routine step(s)` : "Daily rhythm",
          href: "/routines",
          targetIso: localDateTimeToUtcIso(hit.localDate, hit.localTime, routine.timezone),
        });
      }
    } catch {
      // Gracefully skip invalid external RRULE expressions
    }
  }

  for (const rem of reminders) {
    if (rem.status === "dismissed") continue;
    const localDate = formatUtcInUserTz(rem.remind_at, timezone, "yyyy-MM-dd");
    const startTime = formatUtcInUserTz(rem.remind_at, timezone, "HH:mm");
    items.push({
      id: `rem-${rem.id}`,
      sourceId: rem.id,
      kind: "reminder",
      title: rem.title,
      localDate,
      startTime,
      endTime: addMinutesToHm(startTime, 30),
      durationMinutes: 30,
      category: rem.category.replace("_", " "),
      priority: "medium",
      status: rem.status,
      colorTone: "yellow",
      subtitle: "Scheduled reminder",
      href: "/reminders",
      targetIso: rem.remind_at,
    });
  }

  for (const bill of recurringBills) {
    if (!bill.is_active) continue;
    const localDate = formatUtcInUserTz(bill.next_run_at, timezone, "yyyy-MM-dd");
    const startTime = formatUtcInUserTz(bill.next_run_at, timezone, "HH:mm");
    items.push({
      id: `bill-${bill.id}`,
      sourceId: bill.id,
      kind: "bill",
      title: bill.title,
      localDate,
      startTime,
      endTime: addMinutesToHm(startTime, 30),
      durationMinutes: 30,
      category: bill.category_name,
      priority: "high",
      status: "active",
      colorTone: "cyan",
      subtitle: formatMinorCurrency(bill.amount_minor, bill.currency, {
        omitZeroDecimals: true,
      }),
      href: "/finance",
      targetIso: bill.next_run_at,
    });
  }

  return items;
}
