import { z } from "zod";
import { isValidIanaTimezone } from "@/lib/date";
import { reminderCategorySchema } from "@/modules/routine/schema";

const hhmmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
const base64UrlRegex = /^[A-Za-z0-9_-]+=*$/;

function isHttpsUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

function decodeBase64UrlByteLength(value: string): number {
  const unpadded = value.replace(/=+$/, "");
  return Buffer.from(unpadded, "base64url").length;
}

const httpsEndpointSchema = z
  .string()
  .url()
  .max(2000)
  .refine(isHttpsUrl, "Push endpoint must use HTTPS.");

export const pushSubscribeSchema = z.object({
  endpoint: httpsEndpointSchema,
  keys: z.object({
    p256dh: z
      .string()
      .min(10)
      .max(500)
      .refine(
        (v) => base64UrlRegex.test(v) && decodeBase64UrlByteLength(v) === 65,
        "Invalid p256dh subscription key."
      )
      .transform((v) => v.replace(/=+$/, "")),
    auth: z
      .string()
      .min(6)
      .max(500)
      .refine(
        (v) => base64UrlRegex.test(v) && decodeBase64UrlByteLength(v) === 16,
        "Invalid auth subscription key."
      )
      .transform((v) => v.replace(/=+$/, "")),
  }),
  userAgent: z.string().max(300).optional(),
});

export const pushUnsubscribeSchema = z.object({
  endpoint: httpsEndpointSchema,
});

export const pushTestSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  body: z.string().min(1).max(300).optional(),
  url: z
    .string()
    .max(200)
    .refine(
      (v) => v.startsWith("/") && !v.startsWith("//") && !v.includes("\\"),
      "Action URL must be a relative app path."
    )
    .optional(),
  endpoint: httpsEndpointSchema.optional(),
});

export const notificationPreferencesSchema = z.object({
  push_enabled: z.boolean(),
  in_app_enabled: z.boolean(),
  quiet_hours_enabled: z.boolean(),
  quiet_start_local: z.string().regex(hhmmRegex),
  quiet_end_local: z.string().regex(hhmmRegex),
  timezone: z.string().refine((tz) => isValidIanaTimezone(tz)),
  daily_summary_enabled: z.boolean(),
  daily_summary_time_local: z.string().regex(hhmmRegex),
  category_settings: z.record(reminderCategorySchema, z.boolean()),
});

export const notificationActionSchema = z.object({
  action: z.enum(["mark_read", "mark_unread", "dismiss", "snooze"]),
  snooze_minutes: z.number().int().min(5).max(1440).optional(),
});
