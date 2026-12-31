import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { AppHttpError, toSafeErrorResponse } from "@/lib/security/sanitize";
import { updateWalletSchema } from "@/modules/finance/schema";
import {
  deleteWallet,
  getWalletById,
  updateWallet,
} from "@/modules/finance/service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "finance:wallet:get",
      limit: 120,
    });
    const { id } = await context.params;
    const wallet = await getWalletById(user.id, id);
    if (!wallet) {
      throw new AppHttpError("Wallet not found.", 404, "NOT_FOUND");
    }
    return NextResponse.json({ wallet });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "finance:wallet:patch",
      limit: 40,
    });
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateWalletSchema.parse(body);
    const wallet = await updateWallet(user.id, id, parsed);
    return NextResponse.json({ wallet });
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
      rateLimitKey: "finance:wallet:delete",
      limit: 30,
    });
    const { id } = await context.params;
    await deleteWallet(user.id, id);
    return NextResponse.json({ deleted: true });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
