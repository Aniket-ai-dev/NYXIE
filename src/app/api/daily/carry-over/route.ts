import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { carryOverDailySchema } from "@/modules/daily/schema";
import { carryOverDailyTop3 } from "@/modules/daily/service";

export async function POST(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "daily:carry-over",
      limit: 30,
      windowMs: 60_000,
    });
    const body = await request.json();
    const parsed = carryOverDailySchema.parse(body);
    const daily_log = await carryOverDailyTop3(
      user.id,
      parsed.from_date,
      parsed.to_date,
      parsed.task_ids
    );
    return NextResponse.json({ daily_log });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
