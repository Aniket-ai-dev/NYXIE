import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { toggleRecurringTransaction } from "@/modules/finance/service";

const toggleSchema = z.object({ is_active: z.boolean() });

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireApiContext(request);
    const { id } = await context.params;
    const body = await request.json();
    const { is_active } = toggleSchema.parse(body);
    const recurring = await toggleRecurringTransaction(user.id, id, is_active);
    return NextResponse.json({ recurring });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
