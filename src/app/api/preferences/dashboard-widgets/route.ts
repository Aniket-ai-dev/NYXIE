import { NextRequest, NextResponse } from "next/server";
import {
  DEFAULT_DASHBOARD_WIDGETS,
  hasCustomDashboardWidgets,
  normalizeDashboardWidgets,
} from "@/lib/dashboard/widgets";
import { requireApiContext } from "@/lib/security/api-guard";
import { recordAuditLog } from "@/lib/security/audit";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { patchDashboardWidgetsSchema } from "@/lib/validation/preferences";
import {
  getUserIdentityBundle,
  saveDashboardWidgets,
} from "@/services/database/identity";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "prefs:widgets:get",
      limit: 120,
      windowMs: 60_000,
    });
    const identity = await getUserIdentityBundle(user.id);
    const dashboardWidgets = normalizeDashboardWidgets(
      identity?.preferences.dashboard_widgets
    );
    return NextResponse.json({
      dashboard_widgets: dashboardWidgets,
      isCustomized: hasCustomDashboardWidgets(dashboardWidgets),
    });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "prefs:widgets:patch",
      limit: 60,
      windowMs: 60_000,
    });
    const body = await request.json();
    const parsed = patchDashboardWidgetsSchema.parse(body);
    const raw =
      "reset" in parsed
        ? [...DEFAULT_DASHBOARD_WIDGETS]
        : parsed.dashboard_widgets;

    const saved = await saveDashboardWidgets(user.id, raw);
    await recordAuditLog({
      userId: user.id,
      action:
        "reset" in parsed
          ? "preferences.dashboard_widgets_reset"
          : "preferences.dashboard_widgets_updated",
      entityType: "preferences",
      entityId: user.id,
    });

    return NextResponse.json({
      dashboard_widgets: saved,
      isCustomized: hasCustomDashboardWidgets(saved),
    });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
