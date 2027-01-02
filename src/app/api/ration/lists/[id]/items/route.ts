import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { entityIdSchema } from "@/lib/validation/ids";
import {
  addShoppingItemSchema,
  updateShoppingItemSchema,
} from "@/modules/ration/schema";
import {
  addShoppingListItem,
  deleteShoppingListItem,
  updateShoppingListItem,
} from "@/modules/ration/service";

const deleteShoppingItemSchema = z.object({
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
    const parsed = addShoppingItemSchema.parse(body);
    const item = await addShoppingListItem(user.id, id, parsed, idempotencyKey);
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
    const parsed = updateShoppingItemSchema.parse(body);
    const item = await updateShoppingListItem(user.id, id, parsed);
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
      rateLimitKey: "ration:item:delete",
      limit: 60,
    });
    const { id } = await context.params;
    const url = new URL(request.url);
    const queryItemId = url.searchParams.get("itemId");
    let rawItemId: unknown = queryItemId;
    if (!rawItemId) {
      const body = await request.json();
      rawItemId = (body as { itemId?: unknown })?.itemId;
    }
    const parsed = deleteShoppingItemSchema.parse({ itemId: rawItemId });
    await deleteShoppingListItem(user.id, id, parsed.itemId);
    return NextResponse.json({ deleted: true });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
