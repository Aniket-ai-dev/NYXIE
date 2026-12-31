import { NextRequest, NextResponse } from "next/server";
import { recordAuditLog } from "@/lib/security/audit";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { exportUserSnapshot } from "@/services/database/identity";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "export:json",
      limit: 10,
      windowMs: 60_000,
    });
    const userId = user.id;

    const snapshot = await exportUserSnapshot(userId);
    await recordAuditLog({
      userId,
      action: "data.exported",
      entityType: "user",
      entityId: userId,
    });

    return new NextResponse(JSON.stringify(snapshot, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="lifeos-export-${new Date().toISOString().slice(0, 10)}.json"`,
        "Cache-Control": "private, no-store, max-age=0",
        Pragma: "no-cache",
      },
    });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
