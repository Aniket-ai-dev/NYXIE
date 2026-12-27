import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { createReminderSchema } from "@/modules/routine/schema";
import { createReminder, listReminders } from "@/modules/routine/service";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
    const reminders = await listReminders(user.id);
    return NextResponse.json({ reminders });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user, idempotencyKey } = await requireApiContext(request);
    const body = await request.json();
    const parsed = createReminderSchema.parse(body);
    const reminder = await createReminder(user.id, parsed, idempotencyKey);
    return NextResponse.json({ reminder }, { status: 201 });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
