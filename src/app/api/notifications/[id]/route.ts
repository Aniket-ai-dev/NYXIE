import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { notificationActionSchema } from "@/modules/notifications/schema";
import { updateNotificationHistoryItem } from "@/modules/notifications/scheduler";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireApiContext(request);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = notificationActionSchema.parse(body);
    const notification = await updateNotificationHistoryItem(
      user.id,
      id,
      parsed.action,
      parsed.snooze_minutes ?? 30
    );
    return NextResponse.json({ notification });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
