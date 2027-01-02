import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { entityIdSchema } from "@/lib/validation/ids";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { patchTravelItemSchema } from "@/modules/life/schema";
import { toggleTravelVisited } from "@/modules/life/service";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireApiContext(request);
    const { id } = await context.params;
    const validId = entityIdSchema.parse(id);
    const parsed = patchTravelItemSchema.parse(await request.json());
    const item = await toggleTravelVisited(user.id, validId, Boolean(parsed.visited));
    return NextResponse.json({ item });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
