import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { undoAiAction } from "@/modules/ai/service";

const undoBodySchema = z.object({
  messageId: z.string().uuid(),
  actionId: z.union([z.string().uuid(), z.literal("all")]),
});

export async function POST(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "ai:undo",
      limit: 30,
      windowMs: 60_000,
    });
    const body = await request.json();
    const parsed = undoBodySchema.parse(body);
    const result = await undoAiAction(user.id, parsed);
    return NextResponse.json(result);
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
