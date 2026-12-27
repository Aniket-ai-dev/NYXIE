import { rrulestr } from "rrule";
import {
  formatUtcInUserTz,
  localDateTimeToUtcIso,
  resolveTimezone,
} from "@/lib/date";

export function isValidRRule(ruleText: string): boolean {
  try {
    const clean = ruleText.replace(/^RRULE:/i, "").trim();
    if (!clean.includes("FREQ=")) return false;
    rrulestr(clean);
    return true;
  } catch {
    return false;
  }
}

/**
 * Converts a UTC ISO timestamp or Date into a "floating wall-clock" Date whose
 * UTC getters match the local wall-clock year/month/day/hour/minute in `timezone`.
 * Expanding rrule in floating wall-clock space ensures local times (e.g. 07:00)
 * NEVER drift across Daylight Saving Time transitions.
 */
function toFloatingWallClockDate(utcIsoOrDate: string | Date, timezone: string): Date {
  const tz = resolveTimezone(timezone);
  const d = typeof utcIsoOrDate === "string" ? new Date(utcIsoOrDate) : utcIsoOrDate;
  const formatted = formatUtcInUserTz(d, tz, "yyyy-MM-dd'T'HH:mm:ss");
  const [datePart, timePart] = formatted.split("T");
  const [y, m, day] = datePart.split("-").map(Number);
  const [hh, mm, ss] = timePart.split(":").map(Number);
  return new Date(Date.UTC(y, m - 1, day, hh, mm, ss));
}

function floatingWallClockToUtcIso(floating: Date, timezone: string): string {
  const yyyy = String(floating.getUTCFullYear()).padStart(4, "0");
  const mm = String(floating.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(floating.getUTCDate()).padStart(2, "0");
  const hh = String(floating.getUTCHours()).padStart(2, "0");
  const min = String(floating.getUTCMinutes()).padStart(2, "0");
  return localDateTimeToUtcIso(`${yyyy}-${mm}-${dd}`, `${hh}:${min}`, timezone);
}

/**
 * Expands an RFC 5545 RRULE between [windowStartUtc, windowEndUtc] anchored to
 * `anchorStartUtc` in the specified IANA `timezone`.
 */
export function expandRRuleInWindow(params: {
  rruleText: string;
  anchorStartUtc: string | Date;
  timezone: string;
  windowStartUtc: string | Date;
  windowEndUtc: string | Date;
  maxOccurrences?: number;
}): Array<{ utcIso: string; localDate: string; localTime: string }> {
  const tz = resolveTimezone(params.timezone);
  const cleanRule = params.rruleText.replace(/^RRULE:/i, "").trim();
  const dtstartFloating = toFloatingWallClockDate(params.anchorStartUtc, tz);
  const winStartFloating = toFloatingWallClockDate(params.windowStartUtc, tz);
  const winEndFloating = toFloatingWallClockDate(params.windowEndUtc, tz);

  const rule = rrulestr(cleanRule, { dtstart: dtstartFloating });
  const floatingHits = rule
    .between(winStartFloating, winEndFloating, true)
    .slice(0, params.maxOccurrences ?? 200);

  return floatingHits.map((floating) => {
    const utcIso = floatingWallClockToUtcIso(floating, tz);
    return {
      utcIso,
      localDate: formatUtcInUserTz(utcIso, tz, "yyyy-MM-dd"),
      localTime: formatUtcInUserTz(utcIso, tz, "HH:mm"),
    };
  });
}

export function getNextOccurrenceUtc(params: {
  rruleText: string;
  anchorStartUtc: string | Date;
  timezone: string;
  afterUtc?: string | Date;
}): string | null {
  const tz = resolveTimezone(params.timezone);
  const cleanRule = params.rruleText.replace(/^RRULE:/i, "").trim();
  const dtstartFloating = toFloatingWallClockDate(params.anchorStartUtc, tz);
  const afterFloating = toFloatingWallClockDate(
    params.afterUtc ?? new Date(),
    tz
  );
  const rule = rrulestr(cleanRule, { dtstart: dtstartFloating });
  const next = rule.after(afterFloating, false);
  if (!next) return null;
  return floatingWallClockToUtcIso(next, tz);
}

export const RRULE_PRESETS = [
  { label: "Daily", value: "FREQ=DAILY;INTERVAL=1" },
  { label: "Weekdays (Mon–Fri)", value: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR" },
  { label: "Weekly", value: "FREQ=WEEKLY;INTERVAL=1" },
  { label: "Monthly", value: "FREQ=MONTHLY;INTERVAL=1" },
] as const;
