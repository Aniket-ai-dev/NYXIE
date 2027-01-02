import type { ModuleKey } from "@/lib/config";
import type { DashboardWidgetPref } from "@/lib/dashboard/widgets";

export type EnabledModulesMap = Record<ModuleKey, boolean>;

export interface ProfileRow {
  id: string;
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  onboarding_completed: boolean;
  created_at: string;
  updated_at: string;
}

export interface UserPreferencesRow {
  id: string;
  user_id: string;
  currency: string;
  timezone: string;
  wake_time_local: string;
  sleep_time_local: string;
  monthly_budget_target_minor: number;
  enabled_modules: EnabledModulesMap;
  dashboard_widgets?: DashboardWidgetPref[];
  weekly_review_day?: number;
  weekly_review_time_local?: string;
  created_at: string;
  updated_at: string;
}

export interface UserSettingsRow {
  id: string;
  user_id: string;
  theme_mode: "light" | "dark" | "high_contrast";
  compact_mode: boolean;
  date_format: string;
  week_starts_on: number;
  welcome_tour_completed?: boolean;
  created_at: string;
  updated_at: string;
}

export interface AuditLogRow {
  id: string;
  user_id: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  ip_hash: string | null;
  created_at: string;
}

export interface AuthUserSummary {
  id: string;
  email: string;
  emailVerified: boolean;
}
