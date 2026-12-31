import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import {
  getNotificationPreferences,
  listNotificationHistory,
  markAllNotificationsRead,
} from "@/modules/notifications/scheduler";

const notificationsPostSchema = z.object({
  action: z.enum(["mark_all_read"]),
});

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "notifications:list",
      limit: 60,
    });
    const [notifications, preferences] = await Promise.all([
      listNotificationHistory(user.id),
      getNotificationPreferences(user.id),
    ]);
    return NextResponse.json({ notifications, preferences });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "notifications:action",
      limit: 30,
    });
    const body = await request.json();
    const parsed = notificationsPostSchema.parse(body);
    if (parsed.action === "mark_all_read") {
      await markAllNotificationsRead(user.id);
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
