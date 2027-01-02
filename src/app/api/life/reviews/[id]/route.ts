import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { AppHttpError, toSafeErrorResponse } from "@/lib/security/sanitize";
import { reviewIdSchema, upsertReviewSchema } from "@/modules/reviews/schema";
import { getReviewById, upsertReview } from "@/modules/reviews/service";
import { getUserIdentityBundle } from "@/services/database/identity";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireApiContext(request);
    const { id } = await context.params;
    const validId = reviewIdSchema.parse(id);
    const review = await getReviewById(user.id, validId);
    if (!review) throw new AppHttpError("Review not found.", 404, "NOT_FOUND");
    return NextResponse.json(
      { review },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "reviews:write",
      limit: 30,
      windowMs: 60_000,
    });
    const { id } = await context.params;
    const validId = reviewIdSchema.parse(id);
    const identity = await getUserIdentityBundle(user.id);
    const tz = identity?.preferences.timezone ?? "Asia/Kolkata";
    const body = await request.json();
    const parsed = upsertReviewSchema.parse(body);
    const review = await upsertReview(user.id, tz, {
      ...parsed,
      id: validId,
      kind: validId.startsWith("weekly_") ? "weekly" : "monthly",
    });
    return NextResponse.json({ review });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
