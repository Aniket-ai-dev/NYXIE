export type HabitTrackingType = "boolean" | "numeric" | "duration";

export interface HabitRow {
  id: string;
  user_id: string;
  title: string;
  description: string;
  tracking_type: HabitTrackingType;
  target_value: number;
  unit_label: string;
  rrule_text: string;
  timezone: string;
  is_archived: boolean;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}

export interface HabitLogRow {
  id: string;
  user_id: string;
  habit_id: string;
  log_date_local: string;
  completed: boolean;
  numeric_value: number;
  duration_minutes: number;
  notes: string;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}
