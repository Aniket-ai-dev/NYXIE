import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getServerEnv } from "@/lib/env";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { dispatchDueNotificationJobs } from "@/modules/notifications/scheduler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function secretsMatchConstantTime(candidate: string, expected: string): boolean {
  const hashA = crypto.createHash("sha256").update(candidate).digest();
  const hashB = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function isAuthorizedCron(request: NextRequest): {
  authorized: boolean;
  reason: string;
} {
  const { cronSecret } = getServerEnv();
  if (!cronSecret) {
    if (process.env.NODE_ENV !== "production") {
      return { authorized: true, reason: "dev_no_secret" };
    }
    return { authorized: false, reason: "missing_server_secret" };
  }

  const headerSecret = request.headers.get("x-cron-secret")?.trim() ?? "";
  const authHeader = request.headers.get("authorization") ?? "";
  const bearerSecret = authHeader.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? "";

  if (headerSecret && secretsMatchConstantTime(headerSecret, cronSecret)) {
    return { authorized: true, reason: "x-cron-secret" };
  }
  if (bearerSecret && secretsMatchConstantTime(bearerSecret, cronSecret)) {
    return { authorized: true, reason: "bearer" };
  }
  if (!headerSecret && !bearerSecret) {
    return { authorized: false, reason: "missing_request_secret" };
  }
  return { authorized: false, reason: "invalid_secret" };
}

export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  try {
    const auth = isAuthorizedCron(request);
    if (!auth.authorized) {
      console.warn("[cron/notifications] Unauthorized request", {
        reason: auth.reason,
        timestamp: new Date().toISOString(),
      });
      return NextResponse.json(
        { error: "Unauthorized", reason: auth.reason },
        { status: 401 }
      );
    }

    const result = await dispatchDueNotificationJobs(new Date());
    console.info("[cron/notifications] Completed", {
      authVia: auth.reason,
      durationMs: Date.now() - startedAt,
      ...result,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("[cron/notifications] Execution failed", {
      durationMs: Date.now() - startedAt,
      error: error instanceof Error ? error.message : String(error),
    });
    return toSafeErrorResponse(error);
  }
}
