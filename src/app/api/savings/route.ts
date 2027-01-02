import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { createSavingsGoalSchema } from "@/modules/savings/schema";
import {
  createSavingsGoal,
  listSavingsGoals,
} from "@/modules/savings/service";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
    const data = await listSavingsGoals(user.id);
    return NextResponse.json(data, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
    const parsed = createSavingsGoalSchema.parse(await request.json());
    const goal = await createSavingsGoal(user.id, parsed);
    return NextResponse.json({ goal }, { status: 201 });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
