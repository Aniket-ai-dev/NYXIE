import { NextResponse } from "next/server";
import { recordAuditLog } from "@/lib/security/audit";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { getAuthenticatedUser } from "@/services/auth/session";
import { exportUserSnapshot } from "@/services/database/identity";

export async function GET() {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const snapshot = await exportUserSnapshot(user.id);
    await recordAuditLog({
      userId: user.id,
      action: "data.exported",
      entityType: "user",
      entityId: user.id,
    });

    return new NextResponse(JSON.stringify(snapshot, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="lifeos-export-${new Date().toISOString().slice(0, 10)}.json"`,
      },
    });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
