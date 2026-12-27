import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { createWalletSchema } from "@/modules/finance/schema";
import { createWallet, listWallets } from "@/modules/finance/service";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
    const wallets = await listWallets(user.id);
    return NextResponse.json({ wallets });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user, idempotencyKey } = await requireApiContext(request, {
      rateLimitKey: "finance:wallet",
      limit: 30,
    });
    const body = await request.json();
    const parsed = createWalletSchema.parse(body);
    const wallet = await createWallet(user.id, parsed, idempotencyKey);
    return NextResponse.json({ wallet }, { status: 201 });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
