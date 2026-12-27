export type TaskPriority = "low" | "medium" | "high" | "urgent";
export type TaskStatus =
  | "todo"
  | "in_progress"
  | "completed"
  | "snoozed"
  | "archived";

export type TaskColorTag =
  | "yellow"
  | "blue"
  | "lavender"
  | "pink"
  | "mint"
  | "salmon";

export interface TaskChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

export type ReminderCategory =
  | "routine"
  | "task"
  | "deadline"
  | "bill"
  | "budget_alert"
  | "grocery"
  | "meal"
  | "water"
  | "habit"
  | "goal"
  | "ai_insight"
  | "daily_summary";

export type ReminderStatus = "active" | "snoozed" | "completed" | "dismissed";

export interface TaskRow {
  id: string;
  user_id: string;
  title: string;
  notes: string;
  category: string;
  priority: TaskPriority;
  status: TaskStatus;
  due_at: string | null;
  start_at: string | null;
  end_at: string | null;
  estimated_minutes: number | null;
  rrule_text: string | null;
  timezone: string;
  snoozed_until: string | null;
  completed_at: string | null;
  color_tag?: TaskColorTag | null;
  checklist?: TaskChecklistItem[];
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}

export interface RoutineRow {
  id: string;
  user_id: string;
  title: string;
  description: string;
  is_template: boolean;
  is_paused: boolean;
  rrule_text: string;
  timezone: string;
  start_time_local: string;
  sort_order: number;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}

export interface RoutineItemRow {
  id: string;
  user_id: string;
  routine_id: string;
  title: string;
  duration_minutes: number;
  time_offset_minutes: number;
  sort_order: number;
  notes: string;
  last_completed_date_local: string | null;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReminderRow {
  id: string;
  user_id: string;
  title: string;
  notes: string;
  category: ReminderCategory;
  remind_at: string;
  rrule_text: string | null;
  timezone: string;
  status: ReminderStatus;
  snoozed_until: string | null;
  related_entity_type: string | null;
  related_entity_id: string | null;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}
