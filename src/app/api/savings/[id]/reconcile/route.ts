import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { entityIdSchema } from "@/lib/validation/ids";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { rebuildSavingsGoalProjection } from "@/modules/savings/service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "savings:reconcile",
      limit: 20,
      windowMs: 60_000,
    });
    const { id } = await context.params;
    const validId = entityIdSchema.parse(id);
    const result = await rebuildSavingsGoalProjection(user.id, validId);
    return NextResponse.json(result);
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
