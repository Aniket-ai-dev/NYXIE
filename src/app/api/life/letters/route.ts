import { NextRequest, NextResponse } from "next/server";
import { getLocalDateKey } from "@/lib/date";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { createFutureLetterSchema } from "@/modules/life/schema";
import {
  createFutureLetter,
  listFutureLettersSafe,
} from "@/modules/life/service";
import { getUserIdentityBundle } from "@/services/database/identity";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
    const identity = await getUserIdentityBundle(user.id);
    const tz = identity?.preferences.timezone ?? "Asia/Kolkata";
    const todayLocal = getLocalDateKey(new Date(), tz);
    const letters = await listFutureLettersSafe(user.id, todayLocal);
    return NextResponse.json(
      { letters },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "life:letters-create",
      limit: 20,
      windowMs: 60_000,
    });
    const parsed = createFutureLetterSchema.parse(await request.json());
    const letter = await createFutureLetter(user.id, parsed);
    return NextResponse.json({ letter }, { status: 201 });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
