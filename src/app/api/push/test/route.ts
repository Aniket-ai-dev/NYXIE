import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { recordAuditLog } from "@/lib/security/audit";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { pushTestSchema } from "@/modules/notifications/schema";
import { sendTestPushToUser } from "@/modules/notifications/scheduler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "push_test",
      limit: 5,
      windowMs: 60_000,
    });

    let rawBody: unknown = {};
    const text = await request.text();
    if (text.trim()) {
      rawBody = JSON.parse(text);
    }
    const parsed = pushTestSchema.parse(rawBody);

    const outcome = await sendTestPushToUser(user.id, parsed);

    await recordAuditLog({
      userId: user.id,
      action: "notifications.push_test_sent",
      entityType: "push_subscription",
      metadata: {
        ok: outcome.ok,
        reason: outcome.reason,
        attempted: outcome.attempted,
        deliveredCount: outcome.deliveredCount,
        expiredCount: outcome.expiredCount,
        failedCount: outcome.failedCount,
      },
    });

    if (
      outcome.reason === "VAPID_NOT_CONFIGURED" ||
      outcome.reason === "VAPID_KEY_MISMATCH"
    ) {
      return NextResponse.json(
        {
          ...outcome,
          error:
            outcome.reason === "VAPID_NOT_CONFIGURED"
              ? `VAPID is not configured (${outcome.issue ?? "MISSING_CONFIG"}).`
              : `VAPID configuration is invalid or mismatched (${outcome.issue ?? "KEY_PAIR_MISMATCH"}).`,
          code: outcome.reason,
        },
        { status: 503 }
      );
    }

    if (outcome.reason === "NO_ACTIVE_SUBSCRIPTION") {
      return NextResponse.json(
        {
          ...outcome,
          error:
            "No active Web Push subscription was found for this device. Enable Browser Push first.",
          code: outcome.reason,
        },
        { status: 400 }
      );
    }

    if (!outcome.ok) {
      const firstErr = outcome.results.find((r) => r.error)?.error;
      return NextResponse.json(
        {
          ...outcome,
          error:
            firstErr ||
            "Push delivery failed for all active subscriptions on this account.",
          code:
            outcome.expiredCount === outcome.attempted
              ? "SUBSCRIPTION_EXPIRED"
              : "PUSH_FAILED",
        },
        { status: 502 }
      );
    }

    return NextResponse.json(outcome, { status: 200 });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
