import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { entityIdSchema } from "@/lib/validation/ids";
import {
  createRoutineItemSchema,
  updateRoutineItemSchema,
} from "@/modules/routine/schema";
import {
  addRoutineItem,
  deleteRoutineItem,
  updateRoutineItem,
} from "@/modules/routine/service";

const deleteRoutineItemSchema = z.object({
  itemId: entityIdSchema,
});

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

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "routines:item:delete",
      limit: 60,
    });
    const { id } = await context.params;
    const url = new URL(request.url);
    let rawItemId: unknown = url.searchParams.get("itemId");
    if (!rawItemId) {
      const body = await request.json();
      rawItemId = (body as { itemId?: unknown })?.itemId;
    }
    const parsed = deleteRoutineItemSchema.parse({ itemId: rawItemId });
    await deleteRoutineItem(user.id, id, parsed.itemId);
    return NextResponse.json({ deleted: true });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
