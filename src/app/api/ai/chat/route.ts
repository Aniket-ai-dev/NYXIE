import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { runAssistantTurn } from "@/modules/ai/service";

export const maxDuration = 120;

const chatBodySchema = z.object({
  message: z.string().trim().min(1).max(4000),
  executionMode: z.enum(["auto", "preview"]).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "ai:chat",
      limit: 20,
      windowMs: 60_000,
    });
    const body = await request.json();
    const { message, executionMode } = chatBodySchema.parse(body);
    const result = await runAssistantTurn(user.id, message, { executionMode });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
