import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { entityIdSchema } from "@/lib/validation/ids";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { contributeSavingsSchema } from "@/modules/savings/schema";
import { contributeToSavingsGoal } from "@/modules/savings/service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user, idempotencyKey } = await requireApiContext(request, {
      rateLimitKey: "savings:contribute",
      limit: 30,
      windowMs: 60_000,
    });
    const { id } = await context.params;
    const validId = entityIdSchema.parse(id);
    const parsed = contributeSavingsSchema.parse(await request.json());
    const result = await contributeToSavingsGoal(
      user.id,
      validId,
      parsed,
      idempotencyKey
    );
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
