import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { entityIdSchema } from "@/lib/validation/ids";
import {
  createMilestoneSchema,
  toggleMilestoneSchema,
} from "@/modules/goals/schema";
import {
  addGoalMilestone,
  deleteGoalMilestone,
  toggleGoalMilestone,
} from "@/modules/goals/service";

const deleteMilestoneSchema = z.object({
  milestoneId: entityIdSchema,
});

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

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "goals:milestone:delete",
      limit: 60,
    });
    const { id } = await context.params;
    const url = new URL(request.url);
    let rawId: unknown = url.searchParams.get("milestoneId");
    if (!rawId) {
      const body = await request.json();
      rawId = (body as { milestoneId?: unknown })?.milestoneId;
    }
    const parsed = deleteMilestoneSchema.parse({ milestoneId: rawId });
    await deleteGoalMilestone(user.id, id, parsed.milestoneId);
    return NextResponse.json({ deleted: true });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
