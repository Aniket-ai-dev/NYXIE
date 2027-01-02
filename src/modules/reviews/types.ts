export type ReviewKind = "weekly" | "monthly";

export interface ReviewRow {
  /** Deterministic ID: weekly_YYYY-Www or monthly_YYYY-MM */
  id: string;
  user_id: string;
  kind: ReviewKind;
  /** Immutable ISO reporting period start (Monday YYYY-MM-DD for weekly, 01 for monthly) */
  period_start_local: string;
  /** Immutable ISO reporting period end (Sunday YYYY-MM-DD for weekly) */
  period_end_local: string;
  /** Timezone captured when the period record was created */
  period_timezone: string;
  /** Grounded factual counts saved with the review (never fabricated) */
  metrics_snapshot: {
    completed_tasks: number;
    postponed_tasks: number;
    habit_checkins: number;
    active_goals: number;
  };
  ratings: {
    health: number | null;
    work: number | null;
    finance: number | null;
    relationships: number | null;
    growth: number | null;
  };
  wins: string[];
  challenges: string[];
  reflection_q1: string;
  reflection_q2: string;
  reflection_q3: string;
  next_priorities: string[];
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}
