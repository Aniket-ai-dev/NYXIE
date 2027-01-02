import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { createTravelItemSchema } from "@/modules/life/schema";
import { createTravelItem, listTravelItems } from "@/modules/life/service";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
    const items = await listTravelItems(user.id);
    return NextResponse.json({ items });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
    const parsed = createTravelItemSchema.parse(await request.json());
    const item = await createTravelItem(user.id, parsed);
    return NextResponse.json({ item }, { status: 201 });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
