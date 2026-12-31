import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { updateHabitSchema } from "@/modules/habits/schema";
import { deleteHabit, updateHabit } from "@/modules/habits/service";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "habits:patch",
      limit: 60,
    });
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateHabitSchema.parse(body);
    const habit = await updateHabit(user.id, id, parsed);
    return NextResponse.json({ habit });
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
    await deleteHabit(user.id, id);
    return NextResponse.json({ deleted: true });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
