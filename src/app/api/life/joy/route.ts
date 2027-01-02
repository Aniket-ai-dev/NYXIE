import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { createJoyItemSchema } from "@/modules/life/schema";
import { createJoyItem, listJoyItems } from "@/modules/life/service";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
    const items = await listJoyItems(user.id);
    return NextResponse.json({ items });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
    const parsed = createJoyItemSchema.parse(await request.json());
    const item = await createJoyItem(user.id, parsed);
    return NextResponse.json({ item }, { status: 201 });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
