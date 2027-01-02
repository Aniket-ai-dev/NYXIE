import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { entityIdSchema } from "@/lib/validation/ids";
import { AppHttpError, toSafeErrorResponse } from "@/lib/security/sanitize";
import {
  getSavingsGoalById,
  reconcileSavingsGoalReadOnly,
} from "@/modules/savings/service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireApiContext(request);
    const { id } = await context.params;
    const validId = entityIdSchema.parse(id);

    if (request.nextUrl.searchParams.get("reconcile") === "1") {
      const report = await reconcileSavingsGoalReadOnly(user.id, validId);
      return NextResponse.json(report, {
        headers: { "Cache-Control": "private, no-store" },
      });
    }

    const goal = await getSavingsGoalById(user.id, validId);
    if (!goal) throw new AppHttpError("Savings goal not found.", 404, "NOT_FOUND");
    return NextResponse.json({ goal });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
