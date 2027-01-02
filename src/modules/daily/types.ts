export type DailyMood = "great" | "good" | "okay" | "low" | "stressed";

export interface DailyWellnessMetrics {
  sleep_minutes: number | null;
  exercise_minutes: number | null;
  reading_minutes: number | null;
  mindfulness_minutes: number | null;
}

export interface DailyLogRow {
  /** Deterministic document ID matching YYYY-MM-DD in the user's timezone. */
  id: string;
  user_id: string;
  log_date_local: string;
  top_3_task_ids: string[];
  carried_over_from: string | null;
  wellness: DailyWellnessMetrics;
  mood: DailyMood | null;
  wins: string[];
  went_well: string;
  difficult: string;
  improve_tomorrow: string;
  reflection: string;
  tomorrow_priorities: string[];
  checked_out_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DailyWellnessSnapshot {
  date_local: string;
  water_ml: number;
  nutrition_totals: {
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
  };
  wellness: DailyWellnessMetrics;
}
