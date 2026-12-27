import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import {
  getNotificationPreferences,
  listNotificationHistory,
  markAllNotificationsRead,
} from "@/modules/notifications/scheduler";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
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
    const { user } = await requireApiContext(request);
    const body = (await request.json()) as { action?: string };
    if (body.action === "mark_all_read") {
      await markAllNotificationsRead(user.id);
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
