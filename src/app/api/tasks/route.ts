import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { createTaskSchema } from "@/modules/routine/schema";
import { createTask, listTasks } from "@/modules/routine/service";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
    const tasks = await listTasks(user.id);
    return NextResponse.json({ tasks });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user, idempotencyKey } = await requireApiContext(request);
    const body = await request.json();
    const parsed = createTaskSchema.parse(body);
    const task = await createTask(user.id, parsed, idempotencyKey);
    return NextResponse.json({ task }, { status: 201 });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
