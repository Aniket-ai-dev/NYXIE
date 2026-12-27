export type GoalCategory =
  | "financial"
  | "fitness"
  | "learning"
  | "productivity"
  | "personal"
  | "custom";

export type GoalStatus = "active" | "completed" | "paused" | "archived";

export interface GoalRow {
  id: string;
  user_id: string;
  title: string;
  description: string;
  category: GoalCategory;
  target_value: number;
  current_value: number;
  unit_label: string;
  deadline: string | null;
  status: GoalStatus;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}

export interface GoalMilestoneRow {
  id: string;
  user_id: string;
  goal_id: string;
  title: string;
  target_value: number;
  is_completed: boolean;
  completed_at: string | null;
  sort_order: number;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}
