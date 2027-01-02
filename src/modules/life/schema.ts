import { z } from "zod";
import { isSupportedCurrencyCode } from "@/lib/money";

export const joyCategorySchema = z.enum([
  "experience",
  "skill",
  "book",
  "destination",
  "milestone",
]);

export const createJoyItemSchema = z.object({
  title: z.string().trim().min(1).max(160),
  category: joyCategorySchema.default("experience"),
  notes: z.string().trim().max(500).default(""),
});

export const patchJoyItemSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  completed: z.boolean().optional(),
  notes: z.string().trim().max(500).optional(),
});

export const createTravelItemSchema = z.object({
  destination: z.string().trim().min(1).max(160),
  planned_date_local: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  budget_minor: z.number().int().min(0).safe().default(0),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .refine(isSupportedCurrencyCode, "Unsupported currency.")
    .default("INR"),
  notes: z.string().trim().max(500).default(""),
});

export const patchTravelItemSchema = z.object({
  visited: z.boolean().optional(),
  planned_date_local: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  budget_minor: z.number().int().min(0).safe().optional(),
  notes: z.string().trim().max(500).optional(),
});

export const createFutureLetterSchema = z.object({
  title: z.string().trim().min(1).max(160),
  reveal_date_local: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  body: z.string().trim().min(1).max(8000),
});
