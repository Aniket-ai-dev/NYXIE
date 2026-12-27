import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import {
  addShoppingItemSchema,
  updateShoppingItemSchema,
} from "@/modules/ration/schema";
import {
  addShoppingListItem,
  updateShoppingListItem,
} from "@/modules/ration/service";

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
