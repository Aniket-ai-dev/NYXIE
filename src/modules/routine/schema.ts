import { z } from "zod";
import { isValidIanaTimezone } from "@/lib/date";
import { entityIdSchema } from "@/lib/validation/ids";
import { isValidRRule } from "./rrule";

export const rruleStringSchema = z
  .string()
  .trim()
  .min(5)
  .max(300)
  .refine((val) => isValidRRule(val), {
    message: "Invalid RFC 5545 RRULE string.",
  });

export const timezoneSchema = z
  .string()
  .trim()
  .refine((tz) => isValidIanaTimezone(tz), {
    message: "Invalid IANA timezone.",
  });

export const taskColorTagSchema = z.enum([
  "yellow",
  "blue",
  "lavender",
  "pink",
  "mint",
  "salmon",
]);

export const taskChecklistItemSchema = z.object({
  id: z.string().trim().min(1).max(64),
  label: z.string().trim().min(1).max(160),
  done: z.boolean(),
});

export const createTaskSchema = z.object({
  title: z.string().trim().min(1).max(160),
  notes: z.string().trim().max(2000).default(""),
  category: z.string().trim().min(1).max(60).default("Personal"),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
  status: z
    .enum(["todo", "in_progress", "completed", "snoozed", "archived"])
    .default("todo"),
  due_at: z.string().datetime().nullable().optional(),
  start_at: z.string().datetime().nullable().optional(),
  end_at: z.string().datetime().nullable().optional(),
  estimated_minutes: z.number().int().min(0).max(1440).nullable().optional(),
  rrule_text: rruleStringSchema.nullable().optional(),
  timezone: timezoneSchema.default("Asia/Kolkata"),
  color_tag: taskColorTagSchema.nullable().optional(),
  checklist: z.array(taskChecklistItemSchema).max(20).optional(),
});

export const updateTaskSchema = createTaskSchema.partial().extend({
  append_note: z.string().trim().max(500).optional(),
  snoozed_until: z.string().datetime().nullable().optional(),
  completed_at: z.string().datetime().nullable().optional(),
  expected_updated_at: z.string().datetime().optional(),
});

export const createRoutineSchema = z.object({
  title: z.string().trim().min(1).max(140),
  description: z.string().trim().max(1000).default(""),
  is_template: z.boolean().default(false),
  is_paused: z.boolean().default(false),
  rrule_text: rruleStringSchema.default("FREQ=DAILY;INTERVAL=1"),
  timezone: timezoneSchema.default("Asia/Kolkata"),
  start_time_local: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:mm 24-hour format.")
    .default("07:00"),
  sort_order: z.number().int().min(0).default(0),
});

export const updateRoutineSchema = createRoutineSchema.partial();

export const createRoutineItemSchema = z.object({
  title: z.string().trim().min(1).max(140),
  duration_minutes: z.number().int().min(0).max(720).default(15),
  time_offset_minutes: z.number().int().min(0).max(1440).default(0),
  sort_order: z.number().int().min(0).default(0),
  notes: z.string().trim().max(500).default(""),
});

export const updateRoutineItemSchema = createRoutineItemSchema.partial().extend({
  itemId: entityIdSchema,
  last_completed_date_local: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
});

export const reminderCategorySchema = z.enum([
  "routine",
  "task",
  "deadline",
  "bill",
  "budget_alert",
  "grocery",
  "meal",
  "water",
  "habit",
  "goal",
  "ai_insight",
  "daily_summary",
]);

export const createReminderSchema = z.object({
  title: z.string().trim().min(1).max(160),
  notes: z.string().trim().max(1000).default(""),
  category: reminderCategorySchema.default("task"),
  remind_at: z.string().datetime(),
  rrule_text: rruleStringSchema.nullable().optional(),
  timezone: timezoneSchema.default("Asia/Kolkata"),
  related_entity_type: z.string().trim().max(60).nullable().optional(),
  related_entity_id: entityIdSchema.nullable().optional(),
});

export const updateReminderSchema = createReminderSchema.partial().extend({
  status: z.enum(["active", "snoozed", "completed", "dismissed"]).optional(),
  snoozed_until: z.string().datetime().nullable().optional(),
});
