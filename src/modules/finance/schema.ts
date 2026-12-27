import { z } from "zod";

export const createWalletSchema = z.object({
  name: z.string().trim().min(1).max(80),
  type: z.enum(["cash", "bank", "upi", "card", "savings", "other"]).default("bank"),
  currency: z.string().trim().length(3).default("INR"),
  opening_balance_minor: z.number().int().safe(),
});

export const createBudgetSchema = z.object({
  name: z.string().trim().min(1).max(100),
  period_type: z.enum(["monthly", "custom"]).default("monthly"),
  period_start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  period_end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  total_limit_minor: z.number().int().min(0).safe(),
  currency: z.string().trim().length(3).default("INR"),
  alert_threshold_pct: z.number().int().min(1).max(100).default(80),
  categories: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(60),
        allocated_minor: z.number().int().min(0).safe(),
        color: z.string().trim().max(20).default("#A93420"),
      })
    )
    .optional(),
});

export const updateBudgetSchema = createBudgetSchema.partial();

export const createTransactionSchema = z.object({
  wallet_id: z.string().uuid().nullable().optional(),
  budget_id: z.string().uuid().nullable().optional(),
  category_id: z.string().uuid().nullable().optional(),
  type: z.enum(["income", "expense", "transfer"]),
  status: z.enum(["planned", "reserved", "actual", "cancelled"]).default("actual"),
  amount_minor: z.number().int().min(0).safe(),
  currency: z.string().trim().length(3).default("INR"),
  category_name: z.string().trim().min(1).max(60).default("General"),
  payment_method: z.string().trim().min(1).max(40).default("upi"),
  merchant_or_title: z.string().trim().min(1).max(140),
  notes: z.string().trim().max(1000).default(""),
  source_module: z.enum(["manual", "ration", "recurring", "ai"]).default("manual"),
  source_id: z.string().uuid().nullable().optional(),
  receipt_path: z.string().trim().max(300).nullable().optional(),
  occurred_at: z.string().datetime().optional(),
});

export const updateTransactionSchema = createTransactionSchema.partial();

export const createRecurringSchema = z.object({
  wallet_id: z.string().uuid().nullable().optional(),
  budget_id: z.string().uuid().nullable().optional(),
  type: z.enum(["income", "expense"]),
  amount_minor: z.number().int().positive().safe(),
  currency: z.string().trim().length(3).default("INR"),
  title: z.string().trim().min(1).max(120),
  category_name: z.string().trim().min(1).max(60).default("Bills"),
  rrule_text: z.string().trim().min(5).max(300),
  timezone: z.string().trim().min(2).max(80).default("Asia/Kolkata"),
  next_run_at: z.string().datetime(),
});
