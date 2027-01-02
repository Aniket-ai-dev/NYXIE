import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { entityIdSchema } from "@/lib/validation/ids";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { patchJoyItemSchema } from "@/modules/life/schema";
import { toggleJoyItem } from "@/modules/life/service";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireApiContext(request);
    const { id } = await context.params;
    const validId = entityIdSchema.parse(id);
    const parsed = patchJoyItemSchema.parse(await request.json());
    const item = await toggleJoyItem(user.id, validId, Boolean(parsed.completed));
    return NextResponse.json({ item });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
