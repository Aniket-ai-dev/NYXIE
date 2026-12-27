import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { updateNutritionGoalsSchema } from "@/modules/nutrition/schema";
import {
  getNutritionGoals,
  saveNutritionGoals,
} from "@/modules/nutrition/service";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
    const goals = await getNutritionGoals(user.id);
    return NextResponse.json({ goals });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
    const body = await request.json();
    const parsed = updateNutritionGoalsSchema.parse(body);
    const goals = await saveNutritionGoals(user.id, parsed);
    return NextResponse.json({ goals });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
