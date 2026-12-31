import { z } from "zod";
import { rruleStringSchema, timezoneSchema } from "@/modules/routine/schema";

export const createHabitSchema = z.object({
  title: z.string().trim().min(1).max(140),
  description: z.string().trim().max(500).default(""),
  tracking_type: z.enum(["boolean", "numeric", "duration"]).default("boolean"),
  target_value: z.number().positive().max(10000).default(1),
  unit_label: z.string().trim().min(1).max(30).default("check"),
  rrule_text: rruleStringSchema.default("FREQ=DAILY;INTERVAL=1"),
  timezone: timezoneSchema.default("Asia/Kolkata"),
});

export const updateHabitSchema = createHabitSchema.partial().extend({
  is_archived: z.boolean().optional(),
});

export const logHabitSchema = z.object({
  log_date_local: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  completed: z.boolean().default(true),
  numeric_value: z.number().min(0).max(100000).default(0),
  duration_minutes: z.number().int().min(0).max(1440).default(0),
  notes: z.string().trim().max(500).default(""),
});
