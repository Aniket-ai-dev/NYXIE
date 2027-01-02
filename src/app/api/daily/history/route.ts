import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { listDailyLogs } from "@/modules/daily/service";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
    const rawLimit = Number(request.nextUrl.searchParams.get("limit") ?? "30");
    const limit = Number.isFinite(rawLimit)
      ? Math.min(365, Math.max(1, Math.floor(rawLimit)))
      : 30;
    const logs = await listDailyLogs(user.id, { limit });
    return NextResponse.json(
      { logs },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
