import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { createFoodItemSchema } from "@/modules/nutrition/schema";
import { createFoodItem, listFoodItems } from "@/modules/nutrition/service";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
    const foods = await listFoodItems(user.id);
    return NextResponse.json({ foods });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user, idempotencyKey } = await requireApiContext(request);
    const body = await request.json();
    const parsed = createFoodItemSchema.parse(body);
    const food = await createFoodItem(user.id, parsed, idempotencyKey);
    return NextResponse.json({ food }, { status: 201 });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
