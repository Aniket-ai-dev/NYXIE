import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { logHabitSchema } from "@/modules/habits/schema";
import { logHabitProgress } from "@/modules/habits/service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user, idempotencyKey } = await requireApiContext(request);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = logHabitSchema.parse(body);
    const log = await logHabitProgress(user.id, id, parsed, idempotencyKey);
    return NextResponse.json({ log }, { status: 201 });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
