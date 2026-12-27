import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { createMealSchema } from "@/modules/nutrition/schema";
import { createMeal, listMeals } from "@/modules/nutrition/service";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
    const meals = await listMeals(user.id);
    return NextResponse.json({ meals });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user, idempotencyKey } = await requireApiContext(request);
    const body = await request.json();
    const parsed = createMealSchema.parse(body);
    const meal = await createMeal(user.id, parsed, idempotencyKey);
    return NextResponse.json({ meal }, { status: 201 });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
