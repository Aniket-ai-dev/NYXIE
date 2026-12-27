import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { createMealEntrySchema } from "@/modules/nutrition/schema";
import {
  createMealEntry,
  listMealEntries,
} from "@/modules/nutrition/service";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
    const entries = await listMealEntries(user.id);
    return NextResponse.json({ entries });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user, idempotencyKey } = await requireApiContext(request);
    const body = await request.json();
    const parsed = createMealEntrySchema.parse(body);
    const entry = await createMealEntry(user.id, parsed, idempotencyKey);
    return NextResponse.json({ entry }, { status: 201 });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
