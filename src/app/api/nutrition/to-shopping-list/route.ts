import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { mealToShoppingListSchema } from "@/modules/nutrition/schema";
import { pushMealIngredientsToShoppingList } from "@/modules/nutrition/service";

export async function POST(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
    const body = await request.json();
    const parsed = mealToShoppingListSchema.parse(body);
    const result = await pushMealIngredientsToShoppingList(user.id, parsed);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
