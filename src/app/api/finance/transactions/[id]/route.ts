import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { AppHttpError, toSafeErrorResponse } from "@/lib/security/sanitize";
import { updateTransactionSchema } from "@/modules/finance/schema";
import {
  deleteTransaction,
  getTransactionById,
  updateTransaction,
} from "@/modules/finance/service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireApiContext(request);
    const { id } = await context.params;
    const transaction = await getTransactionById(user.id, id);
    if (!transaction) {
      throw new AppHttpError("Transaction not found.", 404, "NOT_FOUND");
    }
    return NextResponse.json({ transaction });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user, idempotencyKey } = await requireApiContext(request, {
      rateLimitKey: "finance:tx-patch",
      limit: 60,
    });
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateTransactionSchema.parse(body);
    const transaction = await updateTransaction(user.id, id, parsed, idempotencyKey);
    return NextResponse.json({ transaction });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user, idempotencyKey } = await requireApiContext(request);
    const { id } = await context.params;
    await deleteTransaction(user.id, id, idempotencyKey);
    return NextResponse.json({ deleted: true });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
