import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { createTransactionSchema } from "@/modules/finance/schema";
import {
  createTransaction,
  listTransactions,
} from "@/modules/finance/service";
import type { TransactionStatus, TransactionType } from "@/modules/finance/types";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
    const url = new URL(request.url);
    const transactions = await listTransactions(user.id, {
      search: url.searchParams.get("search") ?? undefined,
      status: (url.searchParams.get("status") as TransactionStatus) || undefined,
      type: (url.searchParams.get("type") as TransactionType) || undefined,
      category: url.searchParams.get("category") ?? undefined,
      walletId: url.searchParams.get("walletId") ?? undefined,
      budgetId: url.searchParams.get("budgetId") ?? undefined,
    });
    return NextResponse.json({ transactions });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user, idempotencyKey } = await requireApiContext(request, {
      rateLimitKey: "finance:tx",
      limit: 60,
    });
    const body = await request.json();
    const parsed = createTransactionSchema.parse(body);
    const { transaction, deduplicated } = await createTransaction(
      user.id,
      parsed,
      idempotencyKey
    );
    return NextResponse.json(
      { transaction, deduplicated },
      { status: deduplicated ? 200 : 201 }
    );
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
