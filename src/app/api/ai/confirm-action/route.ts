import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { confirmOrDiscardAiAction } from "@/modules/ai/service";

const confirmBodySchema = z.object({
  messageId: z.string().uuid(),
  actionId: z.union([z.string().uuid(), z.literal("all")]),
  decision: z.enum(["confirm", "discard"]),
});

export async function POST(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "ai:confirm",
      limit: 30,
      windowMs: 60_000,
    });
    const body = await request.json();
    const parsed = confirmBodySchema.parse(body);
    const result = await confirmOrDiscardAiAction(user.id, parsed);
    return NextResponse.json(result);
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
