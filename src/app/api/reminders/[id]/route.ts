import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { updateReminderSchema } from "@/modules/routine/schema";
import { deleteReminder, updateReminder } from "@/modules/routine/service";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireApiContext(request);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateReminderSchema.parse(body);
    const reminder = await updateReminder(user.id, id, parsed);
    return NextResponse.json({ reminder });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireApiContext(request);
    const { id } = await context.params;
    await deleteReminder(user.id, id);
    return NextResponse.json({ deleted: true });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
