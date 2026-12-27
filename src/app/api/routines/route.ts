import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { createRoutineSchema } from "@/modules/routine/schema";
import { createRoutine, listRoutines } from "@/modules/routine/service";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
    const data = await listRoutines(user.id);
    return NextResponse.json(data);
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user, idempotencyKey } = await requireApiContext(request);
    const body = await request.json();
    const parsed = createRoutineSchema.parse(body);
    const routine = await createRoutine(user.id, parsed, idempotencyKey);
    return NextResponse.json({ routine }, { status: 201 });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
