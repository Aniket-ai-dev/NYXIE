import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { createGoalSchema } from "@/modules/goals/schema";
import {
  createGoal,
  listGoalsWithMilestones,
} from "@/modules/goals/service";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
    const data = await listGoalsWithMilestones(user.id);
    return NextResponse.json(data);
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user, idempotencyKey } = await requireApiContext(request);
    const body = await request.json();
    const parsed = createGoalSchema.parse(body);
    const goal = await createGoal(user.id, parsed, idempotencyKey);
    return NextResponse.json({ goal }, { status: 201 });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
