import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { createRecurringSchema } from "@/modules/finance/schema";
import {
  createRecurringTransaction,
  listRecurringTransactions,
} from "@/modules/finance/service";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
    const items = await listRecurringTransactions(user.id);
    return NextResponse.json({ recurring: items });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user, idempotencyKey } = await requireApiContext(request);
    const body = await request.json();
    const parsed = createRecurringSchema.parse(body);
    const item = await createRecurringTransaction(
      user.id,
      parsed,
      idempotencyKey
    );
    return NextResponse.json({ recurring: item }, { status: 201 });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
