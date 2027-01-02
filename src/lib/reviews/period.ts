import { getLocalDateKey } from "@/lib/date";

export interface IsoWeekPeriod {
  /** Deterministic document ID: weekly_YYYY-Www */
  reviewId: string;
  isoYear: number;
  isoWeek: number;
  /** Monday YYYY-MM-DD in user's timezone */
  periodStartLocal: string;
  /** Sunday YYYY-MM-DD in user's timezone */
  periodEndLocal: string;
  periodTimezone: string;
}

function addCalendarDays(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

function getUtcDayOfWeek(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/**
 * Computes the immutable ISO-8601 week (Monday 00:00 through Sunday 23:59)
 * containing `localDateKey` using pure calendar arithmetic (DST-safe).
 * Independent of the user's `weekly_review_day` reminder preference.
 */
export function computeIsoWeekPeriod(
  localDateKey: string,
  timezone: string
): IsoWeekPeriod {
  const dow = getUtcDayOfWeek(localDateKey); // 0=Sun..6=Sat
  const offsetToMonday = dow === 0 ? -6 : 1 - dow;
  const monday = addCalendarDays(localDateKey, offsetToMonday);
  const sunday = addCalendarDays(monday, 6);

  // Thursday of this week determines ISO week-year & week number
  const thursday = addCalendarDays(monday, 3);
  const [isoYear] = thursday.split("-").map(Number);
  const jan4 = `${isoYear}-01-04`;
  const jan4Dow = getUtcDayOfWeek(jan4);
  const week1Monday = addCalendarDays(jan4, jan4Dow === 0 ? -6 : 1 - jan4Dow);
  const mondayMs = Date.parse(`${monday}T00:00:00Z`);
  const week1Ms = Date.parse(`${week1Monday}T00:00:00Z`);
  const isoWeek = Math.round((mondayMs - week1Ms) / (7 * 86_400_000)) + 1;

  const paddedWeek = String(isoWeek).padStart(2, "0");
  return {
    reviewId: `weekly_${isoYear}-W${paddedWeek}`,
    isoYear,
    isoWeek,
    periodStartLocal: monday,
    periodEndLocal: sunday,
    periodTimezone: timezone,
  };
}

export function getIsoWeekPeriodFromInstant(
  instant: Date,
  timezone: string
): IsoWeekPeriod {
  return computeIsoWeekPeriod(getLocalDateKey(instant, timezone), timezone);
}

export function parseWeeklyReviewId(
  reviewId: string,
  timezone: string
): IsoWeekPeriod | null {
  const m = /^weekly_(\d{4})-W(\d{2})$/.exec(reviewId);
  if (!m) return null;
  const isoYear = Number(m[1]);
  const isoWeek = Number(m[2]);
  if (isoWeek < 1 || isoWeek > 53) return null;
  const jan4 = `${isoYear}-01-04`;
  const jan4Dow = getUtcDayOfWeek(jan4);
  const week1Monday = addCalendarDays(jan4, jan4Dow === 0 ? -6 : 1 - jan4Dow);
  const targetMonday = addCalendarDays(week1Monday, (isoWeek - 1) * 7);
  const computed = computeIsoWeekPeriod(targetMonday, timezone);
  return computed.reviewId === reviewId ? computed : null;
}

export function listRecentIsoWeekPeriods(
  todayLocal: string,
  timezone: string,
  count: number = 8
): IsoWeekPeriod[] {
  const out: IsoWeekPeriod[] = [];
  for (let i = 0; i < count; i++) {
    out.push(computeIsoWeekPeriod(addCalendarDays(todayLocal, -i * 7), timezone));
  }
  return out;
}
