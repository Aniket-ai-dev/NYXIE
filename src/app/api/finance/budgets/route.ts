import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { createBudgetSchema } from "@/modules/finance/schema";
import { createBudget, listBudgets } from "@/modules/finance/service";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
    const data = await listBudgets(user.id);
    return NextResponse.json(data);
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user, idempotencyKey } = await requireApiContext(request, {
      rateLimitKey: "finance:budget",
      limit: 30,
    });
    const body = await request.json();
    const parsed = createBudgetSchema.parse(body);
    const budget = await createBudget(user.id, parsed, idempotencyKey);
    return NextResponse.json({ budget }, { status: 201 });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
