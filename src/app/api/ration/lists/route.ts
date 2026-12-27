import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { createShoppingListSchema } from "@/modules/ration/schema";
import {
  createShoppingList,
  listShoppingLists,
} from "@/modules/ration/service";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
    const data = await listShoppingLists(user.id);
    return NextResponse.json(data);
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user, idempotencyKey } = await requireApiContext(request);
    const body = await request.json();
    const parsed = createShoppingListSchema.parse(body);
    const list = await createShoppingList(user.id, parsed, idempotencyKey);
    return NextResponse.json({ list }, { status: 201 });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
