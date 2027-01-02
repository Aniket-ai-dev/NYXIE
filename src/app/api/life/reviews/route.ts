import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { upsertReviewSchema } from "@/modules/reviews/schema";
import { listReviews, upsertReview } from "@/modules/reviews/service";
import type { ReviewKind } from "@/modules/reviews/types";
import { getUserIdentityBundle } from "@/services/database/identity";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
    const rawKind = request.nextUrl.searchParams.get("kind");
    const kind: ReviewKind | undefined =
      rawKind === "weekly" || rawKind === "monthly" ? rawKind : undefined;
    const reviews = await listReviews(user.id, kind);
    return NextResponse.json(
      { reviews },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "reviews:write",
      limit: 30,
      windowMs: 60_000,
    });
    const identity = await getUserIdentityBundle(user.id);
    const tz = identity?.preferences.timezone ?? "Asia/Kolkata";
    const body = await request.json();
    const parsed = upsertReviewSchema.parse(body);
    const review = await upsertReview(user.id, tz, parsed);
    return NextResponse.json({ review });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
