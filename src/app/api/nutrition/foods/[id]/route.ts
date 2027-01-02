import { NextRequest, NextResponse } from "next/server";
import { entityIdSchema } from "@/lib/validation/ids";
import { requireApiContext } from "@/lib/security/api-guard";
import { AppHttpError, toSafeErrorResponse } from "@/lib/security/sanitize";
import { createFoodItemSchema } from "@/modules/nutrition/schema";
import {
  deleteFoodItem,
  getFoodItemById,
  updateFoodItem,
} from "@/modules/nutrition/service";

const patchFoodItemSchema = createFoodItemSchema.partial();

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireApiContext(request);
    const { id } = await context.params;
    const validId = entityIdSchema.parse(id);
    const food = await getFoodItemById(user.id, validId);
    if (!food) throw new AppHttpError("Food item not found", 404, "NOT_FOUND");
    return NextResponse.json({ food });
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
    const validId = entityIdSchema.parse(id);
    const body = await request.json();
    const parsed = patchFoodItemSchema.parse(body);
    const food = await updateFoodItem(user.id, validId, parsed);
    return NextResponse.json({ food });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireApiContext(request);
    const { id } = await context.params;
    const validId = entityIdSchema.parse(id);
    await deleteFoodItem(user.id, validId);
    return NextResponse.json({ deleted: true });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
