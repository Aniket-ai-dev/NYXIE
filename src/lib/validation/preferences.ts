import { z } from "zod";
import { CANONICAL_DASHBOARD_WIDGET_IDS } from "@/lib/dashboard/widgets";
import { isValidIanaTimezone } from "@/lib/date";
import { isSupportedCurrencyCode } from "@/lib/money";

export const LEGACY_TIMEZONE_CANONICAL_MAP: Readonly<Record<string, string>> = {
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon",
  "Europe/Kiev": "Europe/Kyiv",
  "America/Buenos_Aires": "America/Argentina/Buenos_Aires",
  "Atlantic/Faeroe": "Atlantic/Faroe",
  "Africa/Asmera": "Africa/Asmara",
};

export function canonicalizeIanaTimezone(tz: string): string {
  const trimmed = tz.trim();
  return LEGACY_TIMEZONE_CANONICAL_MAP[trimmed] ?? trimmed;
}

export const hhmmSchema = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:mm 24-hour format.");

export const currencyCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine(isSupportedCurrencyCode, "Select a supported ISO 4217 currency.");

export const ianaTimezoneSchema = z
  .string()
  .trim()
  .transform(canonicalizeIanaTimezone)
  .refine(isValidIanaTimezone, "Select a valid IANA timezone.");

export const ALLOWED_DATE_FORMATS = [
  "dd MMM yyyy",
  "yyyy-MM-dd",
  "MM/dd/yyyy",
] as const;

export const dateFormatSchema = z.enum(ALLOWED_DATE_FORMATS);

export const weekStartsOnSchema = z
  .number()
  .int()
  .min(0)
  .max(6);

export const themeModeSchema = z.enum(["light", "dark", "high_contrast"]);

export const dashboardWidgetIdSchema = z.enum(CANONICAL_DASHBOARD_WIDGET_IDS);

export const dashboardWidgetPrefSchema = z.object({
  id: z.string().trim().min(1).max(60),
  visible: z.boolean(),
  order: z.number().int().min(0).max(100),
});

export const patchDashboardWidgetsSchema = z.union([
  z.object({
    reset: z.literal(true),
  }),
  z.object({
    dashboard_widgets: z.array(dashboardWidgetPrefSchema).max(32),
  }),
]);
