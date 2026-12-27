import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { recordPriceSchema } from "@/modules/ration/schema";
import { recordProductPrice } from "@/modules/ration/service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireApiContext(request);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = recordPriceSchema.parse(body);
    const price = await recordProductPrice(user.id, id, parsed);
    return NextResponse.json({ price }, { status: 201 });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
