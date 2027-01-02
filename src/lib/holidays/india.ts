export type IndianStateCode =
  | "ALL"
  | "MH"
  | "KA"
  | "DL"
  | "TN"
  | "WB"
  | "TG";

export interface HolidayEntry {
  date: string; // YYYY-MM-DD
  name: string;
  scope: "national" | IndianStateCode;
  kind: "gazetted" | "festival" | "regional";
}

export const INDIAN_STATE_OPTIONS: Array<{ code: IndianStateCode; label: string }> = [
  { code: "ALL", label: "National holidays only" },
  { code: "MH", label: "Maharashtra (MH)" },
  { code: "KA", label: "Karnataka (KA)" },
  { code: "DL", label: "Delhi NCR (DL)" },
  { code: "TN", label: "Tamil Nadu (TN)" },
  { code: "WB", label: "West Bengal (WB)" },
  { code: "TG", label: "Telangana (TG)" },
];

/**
 * Reliable offline dataset of national Indian holidays (2026–2030) plus
 * optional major state observances (Decision Q4). Fixed civil dates are exact;
 * lunar/solar festivals represent standard calendar dates for planning.
 */
export const INDIA_HOLIDAYS: readonly HolidayEntry[] = [
  // Fixed National Holidays (2026–2030)
  ...[2026, 2027, 2028, 2029, 2030].flatMap((y): HolidayEntry[] => [
    { date: `${y}-01-26`, name: "Republic Day", scope: "national", kind: "gazetted" },
    { date: `${y}-08-15`, name: "Independence Day", scope: "national", kind: "gazetted" },
    { date: `${y}-10-02`, name: "Gandhi Jayanti", scope: "national", kind: "gazetted" },
    { date: `${y}-12-25`, name: "Christmas Day", scope: "national", kind: "gazetted" },
    { date: `${y}-05-01`, name: "Maharashtra Day", scope: "MH", kind: "regional" },
    { date: `${y}-11-01`, name: "Kannada Rajyotsava", scope: "KA", kind: "regional" },
    { date: `${y}-04-14`, name: "Tamil New Year / Puthandu", scope: "TN", kind: "regional" },
    { date: `${y}-04-15`, name: "Pohela Boishakh", scope: "WB", kind: "regional" },
    { date: `${y}-06-02`, name: "Telangana Formation Day", scope: "TG", kind: "regional" },
  ]),
  // 2026 major festivals
  { date: "2026-03-04", name: "Holi", scope: "national", kind: "festival" },
  { date: "2026-04-03", name: "Good Friday", scope: "national", kind: "gazetted" },
  { date: "2026-10-20", name: "Dussehra (Vijaya Dashami)", scope: "national", kind: "festival" },
  { date: "2026-11-08", name: "Diwali (Deepavali)", scope: "national", kind: "festival" },
  // 2027 major festivals
  { date: "2027-01-01", name: "New Year's Day", scope: "national", kind: "festival" },
  { date: "2027-01-14", name: "Makar Sankranti / Pongal", scope: "TN", kind: "regional" },
  { date: "2027-03-22", name: "Holi", scope: "national", kind: "festival" },
  { date: "2027-03-26", name: "Good Friday", scope: "national", kind: "gazetted" },
  { date: "2027-09-04", name: "Ganesh Chaturthi", scope: "MH", kind: "regional" },
  { date: "2027-10-09", name: "Dussehra (Vijaya Dashami)", scope: "national", kind: "festival" },
  { date: "2027-10-16", name: "Durga Puja (Saptami)", scope: "WB", kind: "regional" },
  { date: "2027-10-29", name: "Diwali (Deepavali)", scope: "national", kind: "festival" },
  // 2028 major festivals
  { date: "2028-03-11", name: "Holi", scope: "national", kind: "festival" },
  { date: "2028-04-14", name: "Good Friday", scope: "national", kind: "gazetted" },
  { date: "2028-09-27", name: "Dussehra", scope: "national", kind: "festival" },
  { date: "2028-10-17", name: "Diwali", scope: "national", kind: "festival" },
  // 2029 major festivals
  { date: "2029-03-01", name: "Holi", scope: "national", kind: "festival" },
  { date: "2029-03-30", name: "Good Friday", scope: "national", kind: "gazetted" },
  { date: "2029-10-17", name: "Dussehra", scope: "national", kind: "festival" },
  { date: "2029-11-05", name: "Diwali", scope: "national", kind: "festival" },
  // 2030 major festivals
  { date: "2030-03-20", name: "Holi", scope: "national", kind: "festival" },
  { date: "2030-04-19", name: "Good Friday", scope: "national", kind: "gazetted" },
  { date: "2030-10-06", name: "Dussehra", scope: "national", kind: "festival" },
  { date: "2030-10-26", name: "Diwali", scope: "national", kind: "festival" },
];

export function getIndianHolidaysForYear(
  year: number,
  stateCode: IndianStateCode = "ALL"
): HolidayEntry[] {
  const prefix = `${year}-`;
  return INDIA_HOLIDAYS.filter(
    (h) =>
      h.date.startsWith(prefix) &&
      (h.scope === "national" || (stateCode !== "ALL" && h.scope === stateCode))
  ).sort((a, b) => a.date.localeCompare(b.date));
}

export interface LongWeekendSuggestion {
  holidayDate: string;
  holidayName: string;
  weekday: string;
  tip: string;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function findLongWeekends(
  holidays: readonly HolidayEntry[]
): LongWeekendSuggestion[] {
  const out: LongWeekendSuggestion[] = [];
  for (const h of holidays) {
    const [y, m, d] = h.date.split("-").map(Number);
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    if (dow === 1) {
      out.push({
        holidayDate: h.date,
        holidayName: h.name,
        weekday: WEEKDAYS[dow]!,
        tip: "Natural 3-day weekend (Sat–Mon).",
      });
    } else if (dow === 5) {
      out.push({
        holidayDate: h.date,
        holidayName: h.name,
        weekday: WEEKDAYS[dow]!,
        tip: "Natural 3-day weekend (Fri–Sun).",
      });
    } else if (dow === 2) {
      out.push({
        holidayDate: h.date,
        holidayName: h.name,
        weekday: WEEKDAYS[dow]!,
        tip: "Take Monday off for a 4-day break (Sat–Tue).",
      });
    } else if (dow === 4) {
      out.push({
        holidayDate: h.date,
        holidayName: h.name,
        weekday: WEEKDAYS[dow]!,
        tip: "Take Friday off for a 4-day break (Thu–Sun).",
      });
    }
  }
  return out;
}
