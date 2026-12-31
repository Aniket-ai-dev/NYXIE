import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getServerEnv } from "@/lib/env";
import { recordSecurityEvent } from "@/lib/security/audit";
import { getTrustedClientIp } from "@/lib/security/client-ip";
import { checkRateLimitAsync } from "@/lib/security/rate-limit";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { dispatchDueNotificationJobs } from "@/modules/notifications/scheduler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function secretsMatchConstantTime(candidate: string, expected: string): boolean {
  const hashA = crypto.createHash("sha256").update(candidate).digest();
  const hashB = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function isAuthorizedCron(request: NextRequest): boolean {
  const { cronSecret } = getServerEnv();
  // Require CRON_SECRET in production, Vercel preview/staging, and whenever configured (FIX-021).
  if (!cronSecret) {
    return false;
  }

  const headerSecret = request.headers.get("x-cron-secret")?.trim() ?? "";
  const authHeader = request.headers.get("authorization") ?? "";
  const bearerSecret = authHeader.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? "";

  if (headerSecret && secretsMatchConstantTime(headerSecret, cronSecret)) {
    return true;
  }
  if (bearerSecret && secretsMatchConstantTime(bearerSecret, cronSecret)) {
    return true;
  }
  return false;
}

export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  const clientIp = getTrustedClientIp(request);

  try {
    const rate = await checkRateLimitAsync(`cron:notifications:${clientIp}`, 12, 60_000);
    if (rate.unavailable) {
      return NextResponse.json(
        { error: "Service temporarily unavailable." },
        { status: 503 }
      );
    }
    if (!rate.allowed) {
      recordSecurityEvent("rate_limit.exceeded", {
        key: "cron:notifications",
        ip: clientIp,
      });
      return NextResponse.json(
        { error: "Rate limit exceeded." },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    if (!isAuthorizedCron(request)) {
      recordSecurityEvent("cron.unauthorized", {
        path: "/api/cron/notifications",
        ip: clientIp,
      });
      // Generic 401 without revealing internal auth failure reason (FIX-021).
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const result = await dispatchDueNotificationJobs(new Date());
    console.info("[cron/notifications] Completed", {
      durationMs: Date.now() - startedAt,
      processed: result.processed,
      sentCount: result.sentCount,
      deferredCount: result.deferredCount,
      skippedCount: result.skippedCount,
      failedCount: result.failedCount,
      retriedCount: result.retriedCount,
      pushSentCount: result.pushSentCount,
      pushFailedCount: result.pushFailedCount,
      expiredRemovedCount: result.expiredRemovedCount,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("[cron/notifications] Execution failed", {
      durationMs: Date.now() - startedAt,
      code: error instanceof Error ? error.name : "ERROR",
    });
    return toSafeErrorResponse(error);
  }
}
