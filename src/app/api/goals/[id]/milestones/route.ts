import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import {
  createMilestoneSchema,
  toggleMilestoneSchema,
} from "@/modules/goals/schema";
import {
  addGoalMilestone,
  toggleGoalMilestone,
} from "@/modules/goals/service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user, idempotencyKey } = await requireApiContext(request);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = createMilestoneSchema.parse(body);
    const milestone = await addGoalMilestone(user.id, id, parsed, idempotencyKey);
    return NextResponse.json({ milestone }, { status: 201 });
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
    const parsed = toggleMilestoneSchema.parse(body);
    const milestone = await toggleGoalMilestone(
      user.id,
      id,
      parsed.milestoneId,
      parsed.is_completed
    );
    return NextResponse.json({ milestone });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
