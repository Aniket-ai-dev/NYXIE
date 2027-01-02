import { NextRequest, NextResponse } from "next/server";
import { getLocalDateKey } from "@/lib/date";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { localDateSchema, patchDailyLogSchema } from "@/modules/daily/schema";
import {
  buildDefaultDailyLog,
  getDailyLog,
  upsertDailyLog,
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
    const log = (await getDailyLog(user.id, dateLocal)) ?? buildDefaultDailyLog(user.id, dateLocal);
    return NextResponse.json(
      { daily_log: log },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "daily:patch",
      limit: 120,
      windowMs: 60_000,
    });
    const identity = await getUserIdentityBundle(user.id);
    const tz = identity?.preferences.timezone ?? "Asia/Kolkata";
    const body = await request.json();
    const parsed = patchDailyLogSchema.parse(body);
    const dateLocal = parsed.date ?? getLocalDateKey(new Date(), tz);
    const daily_log = await upsertDailyLog(user.id, dateLocal, {
      top_3_task_ids: parsed.top_3_task_ids,
      wellness: parsed.wellness,
      mood: parsed.mood,
      wins: parsed.wins,
      went_well: parsed.went_well,
      difficult: parsed.difficult,
      improve_tomorrow: parsed.improve_tomorrow,
      reflection: parsed.reflection,
      tomorrow_priorities: parsed.tomorrow_priorities,
      mark_checked_out: parsed.mark_checked_out,
    });
    return NextResponse.json({ daily_log });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
