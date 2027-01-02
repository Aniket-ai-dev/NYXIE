import Link from "next/link";
import { getLocalDateKey } from "@/lib/date";
import { listRecentIsoWeekPeriods } from "@/lib/reviews/period";
import { computeReviewMetrics, listReviews } from "@/modules/reviews/service";
import type { ReviewRow } from "@/modules/reviews/types";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";
import { WeeklyReviewClient } from "./WeeklyReviewClient";

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export default async function WeeklyReviewsPage() {
  const user = await requireAuthenticatedUser();
  const identity = await getUserIdentityBundle(user.id);
  const tz = identity?.preferences.timezone ?? "Asia/Kolkata";
  const todayLocal = getLocalDateKey(new Date(), tz);
  const periods = listRecentIsoWeekPeriods(todayLocal, tz, 6);
  const currentPeriod = periods[0]!;

  const [existingReviews, initialMetrics] = await Promise.all([
    listReviews(user.id, "weekly"),
    computeReviewMetrics(
      user.id,
      currentPeriod.periodStartLocal,
      currentPeriod.periodEndLocal,
      tz
    ),
  ]);

  const reviewsById: Record<string, ReviewRow> = {};
  for (const r of existingReviews) {
    reviewsById[r.id] = r;
  }

  const reminderDayIdx = identity?.preferences.weekly_review_day ?? 0;
  const reminderDayLabel = WEEKDAY_NAMES[reminderDayIdx] ?? "Sunday";
  const reminderTimeLocal =
    identity?.preferences.weekly_review_time_local ?? "19:00";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Weekly & Monthly Reviews
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Five-minute grounded review of completed work, habits, and priorities.
            Missed weeks can always be completed retroactively.
          </p>
        </div>
        <Link
          href="/life"
          className="inline-flex min-h-[40px] items-center rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-card)] px-4 text-xs font-extrabold hover:bg-[#FDFD96] hover:text-[#111111]"
        >
          ← Back to Life Hub
        </Link>
      </div>

      <WeeklyReviewClient
        periods={periods}
        reviewsById={reviewsById}
        initialSelectedId={currentPeriod.reviewId}
        initialMetrics={initialMetrics}
        reminderDayLabel={reminderDayLabel}
        reminderTimeLocal={reminderTimeLocal}
      />
    </div>
  );
}
