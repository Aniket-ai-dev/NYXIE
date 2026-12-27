import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { testAiConnectionAndDiscoverModels } from "@/modules/ai/service";

const testBodySchema = z.object({
  provider: z.enum(["openai", "google", "anthropic"]).optional(),
  modelId: z.string().trim().max(100).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "ai:test",
      limit: 20,
      windowMs: 60_000,
    });
    const body = await request.json().catch(() => ({}));
    const parsed = testBodySchema.parse(body);
    const result = await testAiConnectionAndDiscoverModels(user.id, parsed);
    return NextResponse.json(result);
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
