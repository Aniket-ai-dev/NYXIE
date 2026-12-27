import { NextRequest, NextResponse } from "next/server";
import { getServerEnv } from "@/lib/env";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { dispatchDueNotificationJobs } from "@/modules/notifications/scheduler";

function isAuthorizedCron(request: NextRequest): boolean {
  const { cronSecret } = getServerEnv();
  if (!cronSecret) {
    return process.env.NODE_ENV !== "production";
  }
  const headerSecret = request.headers.get("x-cron-secret");
  const authBearer = request.headers
    .get("authorization")
    ?.replace(/^Bearer\s+/i, "");
  return headerSecret === cronSecret || authBearer === cronSecret;
}

export async function POST(request: NextRequest) {
  try {
    if (!isAuthorizedCron(request)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const result = await dispatchDueNotificationJobs(new Date());
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
