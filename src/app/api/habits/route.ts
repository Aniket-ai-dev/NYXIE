import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { createHabitSchema } from "@/modules/habits/schema";
import { createHabit, listHabitsWithLogs } from "@/modules/habits/service";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
    const data = await listHabitsWithLogs(user.id);
    return NextResponse.json(data);
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user, idempotencyKey } = await requireApiContext(request);
    const body = await request.json();
    const parsed = createHabitSchema.parse(body);
    const habit = await createHabit(user.id, parsed, idempotencyKey);
    return NextResponse.json({ habit }, { status: 201 });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
