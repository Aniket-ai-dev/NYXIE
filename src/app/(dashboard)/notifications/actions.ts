"use server";

import { revalidatePath } from "next/cache";
import { isValidIanaTimezone } from "@/lib/date";
import { recordAuditLog } from "@/lib/security/audit";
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
  const timezone = String(formData.get("timezone") ?? "Asia/Kolkata").trim();
  if (!isValidIanaTimezone(timezone)) {
    return { status: "error", message: "Invalid timezone selected." };
  }

  const categorySettings = {} as Record<ReminderCategory, boolean>;
  for (const cat of ALL_CATEGORIES) {
    categorySettings[cat] = formData.get(`cat_${cat}`) === "on";
  }

  await saveNotificationPreferences(user.id, {
    push_enabled: formData.get("push_enabled") === "on",
    in_app_enabled: formData.get("in_app_enabled") === "on",
    quiet_hours_enabled: formData.get("quiet_hours_enabled") === "on",
    quiet_start_local: String(formData.get("quiet_start_local") ?? "22:30"),
    quiet_end_local: String(formData.get("quiet_end_local") ?? "07:00"),
    timezone,
    daily_summary_enabled: formData.get("daily_summary_enabled") === "on",
    daily_summary_time_local: String(
      formData.get("daily_summary_time_local") ?? "08:00"
    ),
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
