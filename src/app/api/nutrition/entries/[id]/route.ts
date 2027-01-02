import { NextRequest, NextResponse } from "next/server";
import { entityIdSchema } from "@/lib/validation/ids";
import { requireApiContext } from "@/lib/security/api-guard";
import { AppHttpError, toSafeErrorResponse } from "@/lib/security/sanitize";
import { createMealEntrySchema } from "@/modules/nutrition/schema";
import {
  deleteMealEntry,
  getMealEntryById,
  updateMealEntry,
} from "@/modules/nutrition/service";

const patchMealEntrySchema = createMealEntrySchema
  .omit({ food_item_id: true, meal_id: true })
  .partial();

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireApiContext(request);
    const { id } = await context.params;
    const validId = entityIdSchema.parse(id);
    const entry = await getMealEntryById(user.id, validId);
    if (!entry) throw new AppHttpError("Meal entry not found", 404, "NOT_FOUND");
    return NextResponse.json({ entry });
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
    const parsed = patchMealEntrySchema.parse(body);
    const entry = await updateMealEntry(user.id, validId, parsed);
    return NextResponse.json({ entry });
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
    await deleteMealEntry(user.id, validId);
    return NextResponse.json({ deleted: true });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
