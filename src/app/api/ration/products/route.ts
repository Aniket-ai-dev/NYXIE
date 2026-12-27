import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { createProductSchema } from "@/modules/ration/schema";
import { createProduct, listProducts } from "@/modules/ration/service";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
    const data = await listProducts(user.id);
    return NextResponse.json(data);
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user, idempotencyKey } = await requireApiContext(request);
    const body = await request.json();
    const parsed = createProductSchema.parse(body);
    const product = await createProduct(user.id, parsed, idempotencyKey);
    return NextResponse.json({ product }, { status: 201 });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
