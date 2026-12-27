import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { confirmPurchaseSchema } from "@/modules/ration/schema";
import { confirmShoppingListPurchase } from "@/modules/ration/service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user, idempotencyKey } = await requireApiContext(request, {
      rateLimitKey: "ration:confirm",
      limit: 20,
    });
    const { id } = await context.params;
    const body = await request.json();
    const parsed = confirmPurchaseSchema.parse(body);
    const result = await confirmShoppingListPurchase(
      user.id,
      id,
      parsed,
      idempotencyKey
    );
    return NextResponse.json(result, {
      status: result.deduplicated ? 200 : 201,
    });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
