import { formatInTimeZone, fromZonedTime, toZonedTime } from "date-fns-tz";
import { APP_CONFIG } from "./config";

export function isValidIanaTimezone(tz: string): boolean {
  const trimmed = tz.trim();
  if (!trimmed) return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

const LEGACY_TZ_MAP: Readonly<Record<string, string>> = {
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon",
  "Europe/Kiev": "Europe/Kyiv",
  "America/Buenos_Aires": "America/Argentina/Buenos_Aires",
  "Atlantic/Faeroe": "Atlantic/Faroe",
  "Africa/Asmera": "Africa/Asmara",
};

export function resolveTimezone(tz?: string | null): string {
  const trimmed = tz?.trim();
  if (!trimmed) return APP_CONFIG.defaultTimezone;
  const canonical = LEGACY_TZ_MAP[trimmed] ?? trimmed;
  if (isValidIanaTimezone(canonical)) return canonical;
  return APP_CONFIG.defaultTimezone;
}

export function nowUtcIso(): string {
  return new Date().toISOString();
}

export function getCurrentEpochMs(): number {
  return Date.now();
}

export function formatUtcInUserTz(
  utcInput: string | Date,
  timezone: string,
  pattern = "dd MMM yyyy, hh:mm a"
): string {
  const tz = resolveTimezone(timezone);
  const date = typeof utcInput === "string" ? new Date(utcInput) : utcInput;
  return formatInTimeZone(date, tz, pattern);
}

export function getLocalDateKey(
  utcInput: string | Date,
  timezone: string
): string {
  return formatUtcInUserTz(utcInput, timezone, "yyyy-MM-dd");
}

export function getLocalTimeKey(
  utcInput: string | Date,
  timezone: string
): string {
  return formatUtcInUserTz(utcInput, timezone, "HH:mm");
}

/**
 * Converts a local date ("2026-03-15") + local time ("07:30") in a given IANA
 * timezone to an exact UTC ISO timestamp string.
 */
export function localDateTimeToUtcIso(
  localDate: string,
  localTime: string,
  timezone: string
): string {
  const tz = resolveTimezone(timezone);
  const utcDate = fromZonedTime(`${localDate} ${localTime}:00`, tz);
  return utcDate.toISOString();
}

export function toUserZonedDate(utcInput: string | Date, timezone: string): Date {
  const tz = resolveTimezone(timezone);
  const date = typeof utcInput === "string" ? new Date(utcInput) : utcInput;
  return toZonedTime(date, tz);
}

export function getTimeOfDayGreeting(
  utcInput: Date,
  timezone: string
): "Good morning" | "Good afternoon" | "Good evening" {
  const hour = Number.parseInt(
    formatUtcInUserTz(utcInput, timezone, "H"),
    10
  );
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}
