import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { themeModeSchema } from "@/lib/validation/preferences";
import { setUserThemeMode } from "@/services/database/identity";

const themePatchSchema = z.object({
  theme_mode: themeModeSchema,
});

export async function PATCH(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "prefs:theme:patch",
      limit: 60,
      windowMs: 60_000,
    });
    const body = await request.json();
    const { theme_mode } = themePatchSchema.parse(body);
    await setUserThemeMode(user.id, theme_mode);
    return NextResponse.json({ theme_mode });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
