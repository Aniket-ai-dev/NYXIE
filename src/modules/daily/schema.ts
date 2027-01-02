import { z } from "zod";
import { entityIdSchema } from "@/lib/validation/ids";

export const localDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const dailyMoodSchema = z.enum([
  "great",
  "good",
  "okay",
  "low",
  "stressed",
]);

export const dailyWellnessPatchSchema = z
  .object({
    sleep_minutes: z.number().int().min(0).max(1440).nullable().optional(),
    exercise_minutes: z.number().int().min(0).max(1440).nullable().optional(),
    reading_minutes: z.number().int().min(0).max(1440).nullable().optional(),
    mindfulness_minutes: z.number().int().min(0).max(1440).nullable().optional(),
  })
  .strict();

export const patchDailyLogSchema = z.object({
  date: localDateSchema.optional(),
  top_3_task_ids: z.array(entityIdSchema).max(3).optional(),
  wellness: dailyWellnessPatchSchema.optional(),
  mood: dailyMoodSchema.nullable().optional(),
  wins: z.array(z.string().trim().min(1).max(200)).max(10).optional(),
  went_well: z.string().trim().max(1000).optional(),
  difficult: z.string().trim().max(1000).optional(),
  improve_tomorrow: z.string().trim().max(1000).optional(),
  reflection: z.string().trim().max(2000).optional(),
  tomorrow_priorities: z.array(z.string().trim().min(1).max(200)).max(5).optional(),
  mark_checked_out: z.boolean().optional(),
});

export const carryOverDailySchema = z.object({
  from_date: localDateSchema,
  to_date: localDateSchema,
  task_ids: z.array(entityIdSchema).min(1).max(3),
});

export const patchWellnessSchema = z
  .object({
    date: localDateSchema.optional(),
    /** Routes to nutrition_logs/{date}.water_ml */
    water_ml: z.number().int().min(0).max(15000).optional(),
    /** Increments/decrements nutrition_logs/{date}.water_ml atomically */
    water_delta_ml: z.number().int().min(-5000).max(5000).optional(),
    /** Routes to daily_logs/{date}.wellness */
    sleep_minutes: z.number().int().min(0).max(1440).nullable().optional(),
    exercise_minutes: z.number().int().min(0).max(1440).nullable().optional(),
    reading_minutes: z.number().int().min(0).max(1440).nullable().optional(),
    mindfulness_minutes: z.number().int().min(0).max(1440).nullable().optional(),
  })
  .strict();
