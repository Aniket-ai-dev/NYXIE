import { z } from "zod";

export const reviewIdSchema = z
  .string()
  .trim()
  .regex(/^(weekly_\d{4}-W\d{2}|monthly_\d{4}-\d{2})$/, "Invalid review ID.");

const ratingSchema = z.number().int().min(1).max(5).nullable().optional();

export const upsertReviewSchema = z.object({
  id: reviewIdSchema.optional(),
  kind: z.enum(["weekly", "monthly"]).default("weekly"),
  ratings: z
    .object({
      health: ratingSchema,
      work: ratingSchema,
      finance: ratingSchema,
      relationships: ratingSchema,
      growth: ratingSchema,
    })
    .optional(),
  wins: z.array(z.string().trim().min(1).max(200)).max(10).optional(),
  challenges: z.array(z.string().trim().min(1).max(200)).max(10).optional(),
  reflection_q1: z.string().trim().max(1000).optional(),
  reflection_q2: z.string().trim().max(1000).optional(),
  reflection_q3: z.string().trim().max(1000).optional(),
  next_priorities: z.array(z.string().trim().min(1).max(200)).max(3).optional(),
  mark_completed: z.boolean().optional(),
});
