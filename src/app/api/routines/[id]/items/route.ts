import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import {
  createRoutineItemSchema,
  updateRoutineItemSchema,
} from "@/modules/routine/schema";
import { addRoutineItem, updateRoutineItem } from "@/modules/routine/service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user, idempotencyKey } = await requireApiContext(request);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = createRoutineItemSchema.parse(body);
    const item = await addRoutineItem(user.id, id, parsed, idempotencyKey);
    return NextResponse.json({ item }, { status: 201 });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireApiContext(request);
    const { id } = await context.params;
    const body = await request.json();
    const { itemId, ...patch } = updateRoutineItemSchema.parse(body);
    const item = await updateRoutineItem(user.id, id, itemId, patch);
    return NextResponse.json({ item });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
