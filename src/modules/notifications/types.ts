import type { ReminderCategory } from "@/modules/routine/types";

export interface PushSubscriptionRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface MaskedPushSubscription {
  id: string;
  endpoint_hash: string;
  endpoint_host: string;
  user_agent: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface NotificationPreferencesRow {
  id: string;
  user_id: string;
  push_enabled: boolean;
  in_app_enabled: boolean;
  quiet_hours_enabled: boolean;
  quiet_start_local: string;
  quiet_end_local: string;
  timezone: string;
  daily_summary_enabled: boolean;
  daily_summary_time_local: string;
  category_settings: Record<ReminderCategory, boolean>;
  created_at: string;
  updated_at: string;
}

export type NotificationJobStatus =
  | "pending"
  | "processing"
  | "sent"
  | "deferred"
  | "failed"
  | "cancelled";

export interface NotificationJobRow {
  id: string;
  user_id: string;
  reminder_id: string | null;
  category: ReminderCategory;
  title: string;
  body: string;
  payload: Record<string, unknown>;
  scheduled_for: string;
  status: NotificationJobStatus;
  dedupe_key: string;
  attempts: number;
  claim_token?: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface NotificationHistoryRow {
  id: string;
  user_id: string;
  job_id: string | null;
  category: ReminderCategory;
  title: string;
  body: string;
  action_url: string;
  is_read: boolean;
  read_at: string | null;
  snoozed_until: string | null;
  dismissed_at: string | null;
  dedupe_key: string;
  created_at: string;
}
