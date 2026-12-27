import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/lib/security/api-guard";
import { recordAuditLog } from "@/lib/security/audit";
import { AppHttpError, toSafeErrorResponse } from "@/lib/security/sanitize";
import { setWelcomeTourCompleted } from "@/services/database/identity";

const tourStateSchema = z.object({
  completed: z.boolean().default(true),
});

export async function POST(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "profile:welcome-tour",
      limit: 30,
      windowMs: 60_000,
    });

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw new AppHttpError("Invalid JSON payload.", 400, "INVALID_JSON");
    }

    const parsed = tourStateSchema.parse(rawBody);
    await setWelcomeTourCompleted(user.id, parsed.completed);

    await recordAuditLog({
      userId: user.id,
      action: parsed.completed ? "walkthrough.completed" : "walkthrough.reset",
      entityType: "user_settings",
      entityId: user.id,
    });

    return NextResponse.json({
      ok: true,
      completed: parsed.completed,
    });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
