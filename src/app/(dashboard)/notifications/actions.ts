"use server";

import { revalidatePath } from "next/cache";
import { recordAuditLog } from "@/lib/security/audit";
import { checkRateLimitAsync } from "@/lib/security/rate-limit";
import { hhmmSchema, ianaTimezoneSchema } from "@/lib/validation/preferences";
import { saveNotificationPreferences } from "@/modules/notifications/scheduler";
import type { ReminderCategory } from "@/modules/routine/types";
import type { ActionState } from "@/services/auth/actions";
import { requireAuthenticatedUser } from "@/services/auth/session";

const ALL_CATEGORIES: ReminderCategory[] = [
  "routine",
  "task",
  "deadline",
  "bill",
  "budget_alert",
  "grocery",
  "meal",
  "water",
  "habit",
  "goal",
  "ai_insight",
  "daily_summary",
];

export async function saveNotificationPreferencesAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireAuthenticatedUser();
  const rate = await checkRateLimitAsync(
    `notifications:prefs:${user.id}`,
    20,
    60_000
  );
  if (rate.unavailable) {
    return {
      status: "error",
      message: "Service temporarily unavailable. Please try again shortly.",
    };
  }
  if (!rate.allowed) {
    return {
      status: "error",
      message: "Too many updates. Please wait a minute.",
    };
  }

  const parsedTimezone = ianaTimezoneSchema.safeParse(
    String(formData.get("timezone") ?? "Asia/Kolkata")
  );
  if (!parsedTimezone.success) {
    return { status: "error", message: "Invalid timezone selected." };
  }

  const parsedQuietStart = hhmmSchema.safeParse(
    String(formData.get("quiet_start_local") ?? "22:30")
  );
  const parsedQuietEnd = hhmmSchema.safeParse(
    String(formData.get("quiet_end_local") ?? "07:00")
  );
  const parsedSummaryTime = hhmmSchema.safeParse(
    String(formData.get("daily_summary_time_local") ?? "08:00")
  );
  if (
    !parsedQuietStart.success ||
    !parsedQuietEnd.success ||
    !parsedSummaryTime.success
  ) {
    return {
      status: "error",
      message: "Notification times must use HH:mm 24-hour format.",
    };
  }

  const categorySettings = {} as Record<ReminderCategory, boolean>;
  for (const cat of ALL_CATEGORIES) {
    categorySettings[cat] = formData.get(`cat_${cat}`) === "on";
  }

  await saveNotificationPreferences(user.id, {
    push_enabled: formData.get("push_enabled") === "on",
    in_app_enabled: formData.get("in_app_enabled") === "on",
    quiet_hours_enabled: formData.get("quiet_hours_enabled") === "on",
    quiet_start_local: parsedQuietStart.data,
    quiet_end_local: parsedQuietEnd.data,
    timezone: parsedTimezone.data,
    daily_summary_enabled: formData.get("daily_summary_enabled") === "on",
    daily_summary_time_local: parsedSummaryTime.data,
    category_settings: categorySettings,
  });

  await recordAuditLog({
    userId: user.id,
    action: "notifications.preferences_updated",
    entityType: "notification_preferences",
    entityId: user.id,
  });

  revalidatePath("/notifications");

  return { status: "success", message: "Notification preferences saved." };
}
