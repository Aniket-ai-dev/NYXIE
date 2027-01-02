import { NextRequest, NextResponse } from "next/server";
import { entityIdSchema } from "@/lib/validation/ids";
import { requireApiContext } from "@/lib/security/api-guard";
import { AppHttpError, toSafeErrorResponse } from "@/lib/security/sanitize";
import { createMealSchema } from "@/modules/nutrition/schema";
import {
  deleteMeal,
  getMealById,
  updateMeal,
} from "@/modules/nutrition/service";

const patchMealSchema = createMealSchema.partial();

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireApiContext(request);
    const { id } = await context.params;
    const validId = entityIdSchema.parse(id);
    const meal = await getMealById(user.id, validId);
    if (!meal) throw new AppHttpError("Meal not found", 404, "NOT_FOUND");
    return NextResponse.json({ meal });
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
    const parsed = patchMealSchema.parse(body);
    const meal = await updateMeal(user.id, validId, parsed);
    return NextResponse.json({ meal });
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
    await deleteMeal(user.id, validId);
    return NextResponse.json({ deleted: true });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
