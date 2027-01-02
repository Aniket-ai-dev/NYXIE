import { z } from "zod";
import { isSupportedCurrencyCode } from "@/lib/money";
import { entityIdSchema } from "@/lib/validation/ids";

export const createSavingsGoalSchema = z.object({
  title: z.string().trim().min(1).max(120),
  category: z.string().trim().min(1).max(60).default("Emergency"),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .refine(isSupportedCurrencyCode, "Unsupported ISO 4217 currency code.")
    .default("INR"),
  target_amount_minor: z.number().int().positive().safe(),
  deadline_local: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  source_wallet_id: entityIdSchema.nullable().optional(),
  destination_wallet_id: entityIdSchema.nullable().optional(),
});

export const contributeSavingsSchema = z.object({
  kind: z.enum(["earmark", "earmark_reversal", "transfer"]),
  amount_minor: z.number().int().positive().safe(),
  source_wallet_id: entityIdSchema.nullable().optional(),
  destination_wallet_id: entityIdSchema.nullable().optional(),
  reverses_contribution_id: entityIdSchema.nullable().optional(),
  note: z.string().trim().max(300).default(""),
  confirm_transfer: z.boolean().optional(),
  confirm_overdraft: z.boolean().optional(),
});
