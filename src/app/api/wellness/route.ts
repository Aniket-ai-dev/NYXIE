import { NextRequest, NextResponse } from "next/server";
import { getLocalDateKey } from "@/lib/date";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { localDateSchema, patchWellnessSchema } from "@/modules/daily/schema";
import {
  getDailyWellnessSnapshot,
  updateDailyWellness,
} from "@/modules/daily/service";
import { getUserIdentityBundle } from "@/services/database/identity";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
    const identity = await getUserIdentityBundle(user.id);
    const tz = identity?.preferences.timezone ?? "Asia/Kolkata";
    const dateParam = request.nextUrl.searchParams.get("date");
    const dateLocal = dateParam
      ? localDateSchema.parse(dateParam)
      : getLocalDateKey(new Date(), tz);
    const snapshot = await getDailyWellnessSnapshot(user.id, dateLocal, tz);
    return NextResponse.json(snapshot, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "wellness:patch",
      limit: 120,
      windowMs: 60_000,
    });
    const identity = await getUserIdentityBundle(user.id);
    const tz = identity?.preferences.timezone ?? "Asia/Kolkata";
    const body = await request.json();
    const parsed = patchWellnessSchema.parse(body);
    const dateLocal = parsed.date ?? getLocalDateKey(new Date(), tz);
    const snapshot = await updateDailyWellness(user.id, dateLocal, tz, {
      water_ml: parsed.water_ml,
      water_delta_ml: parsed.water_delta_ml,
      sleep_minutes: parsed.sleep_minutes,
      exercise_minutes: parsed.exercise_minutes,
      reading_minutes: parsed.reading_minutes,
      mindfulness_minutes: parsed.mindfulness_minutes,
    });
    return NextResponse.json(snapshot);
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
