import { z } from "zod";
import { entityIdSchema } from "@/lib/validation/ids";

export const createGoalSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(1000).default(""),
  category: z
    .enum([
      "financial",
      "fitness",
      "learning",
      "productivity",
      "personal",
      "custom",
    ])
    .default("personal"),
  target_value: z.number().positive().max(1_000_000_000).default(100),
  current_value: z.number().min(0).max(1_000_000_000).default(0),
  unit_label: z.string().trim().min(1).max(30).default("%"),
  deadline: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
});

export const updateGoalSchema = createGoalSchema.partial().extend({
  status: z.enum(["active", "completed", "paused", "archived"]).optional(),
});

export const createMilestoneSchema = z.object({
  title: z.string().trim().min(1).max(160),
  target_value: z.number().min(0).max(1_000_000_000).default(0),
  sort_order: z.number().int().min(0).default(0),
});

export const toggleMilestoneSchema = z.object({
  milestoneId: entityIdSchema,
  is_completed: z.boolean(),
});
