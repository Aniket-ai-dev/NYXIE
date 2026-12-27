import type { PastelTone } from "@/components/ui/primitives";
import type { TaskChecklistItem, TaskPriority } from "@/modules/routine/types";

export type TimelineItemKind = "task" | "routine" | "reminder" | "bill";

export interface TimelineItem {
  id: string;
  sourceId: string;
  kind: TimelineItemKind;
  title: string;
  localDate: string; // yyyy-MM-dd
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  durationMinutes: number;
  category: string;
  priority: TaskPriority;
  status: string;
  colorTone: PastelTone;
  checklist?: TaskChecklistItem[];
  subtitle?: string;
  href: string;
  targetIso?: string;
}

export interface HeroFocusData {
  id: string;
  sourceId: string;
  kind: "task" | "reminder" | "routine" | "goal";
  title: string;
  subtitle: string;
  badgeLabel: string;
  targetIso: string | null;
  starRating: number;
  metaLeft: string;
  metaRight: string;
  href: string;
  canCompleteDirect: boolean;
}

export interface AnalyticsSummaryData {
  completedCount: number;
  pendingCount: number;
  completionRatePct: number;
  domainBreakdown: Array<{
    key: string;
    label: string;
    count: number;
    pct: number;
  }>;
  weeklyActivity: Array<{
    weekLabel: string;
    rangeLabel: string;
    count: number;
    deltaLabel: string;
  }>;
}

export interface UrgentQueueData {
  todayLabel: string;
  urgentTasks: Array<{
    id: string;
    title: string;
    timeLabel: string;
    statusLabel: string;
    progressPct: number;
    category: string;
    tone: PastelTone;
    href: string;
  }>;
  nextRoutine: {
    title: string;
    timeLabel: string;
    description: string;
    stepsDone: number;
    stepsTotal: number;
  } | null;
  financeSnapshot: {
    remainingFormatted: string;
    actualSpentFormatted: string;
    activeListsCount: number;
    openTasksCount: number;
  };
  habitsSnapshot: {
    completedToday: number;
    totalHabits: number;
    topStreakDays: number;
    focusGoalTitle: string | null;
    focusGoalPct: number;
  };
}
