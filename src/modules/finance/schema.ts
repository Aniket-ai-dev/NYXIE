import { z } from "zod";
import { isSupportedCurrencyCode } from "@/lib/money";
import { entityIdSchema } from "@/lib/validation/ids";

const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine(isSupportedCurrencyCode, "Unsupported ISO 4217 currency code.");

export const receiptPathSchema = z
  .string()
  .trim()
  .max(300)
  .refine(
    (val) =>
      !val.includes("..") &&
      !val.includes("\\") &&
      /^receipts\/[A-Za-z0-9_-]{1,128}\/[A-Za-z0-9][A-Za-z0-9._-]{0,160}\.(jpg|jpeg|png|webp|pdf)$/.test(
        val
      ),
    "Invalid receipt path format."
  );

export const createWalletSchema = z.object({
  name: z.string().trim().min(1).max(80),
  type: z.enum(["cash", "bank", "upi", "card", "savings", "other"]).default("bank"),
  currency: currencySchema.default("INR"),
  opening_balance_minor: z.number().int().safe(),
});

export const updateWalletSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  type: z.enum(["cash", "bank", "upi", "card", "savings", "other"]).optional(),
  currency: currencySchema.optional(),
  is_archived: z.boolean().optional(),
});

export const createBudgetSchema = z.object({
  name: z.string().trim().min(1).max(100),
  period_type: z.enum(["monthly", "custom"]).default("monthly"),
  period_start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  period_end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  total_limit_minor: z.number().int().min(0).safe(),
  currency: currencySchema.default("INR"),
  alert_threshold_pct: z.number().int().min(1).max(100).default(80),
  categories: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(60),
        allocated_minor: z.number().int().min(0).safe(),
        color: z.string().trim().max(20).default("#F4D738"),
      })
    )
    .optional(),
});

export const updateBudgetSchema = createBudgetSchema.partial();

const baseTransactionFields = {
  wallet_id: entityIdSchema.nullable().optional(),
  destination_wallet_id: entityIdSchema.nullable().optional(),
  budget_id: entityIdSchema.nullable().optional(),
  category_id: entityIdSchema.nullable().optional(),
  type: z.enum(["income", "expense", "transfer"]),
  status: z.enum(["planned", "reserved", "actual", "cancelled"]).default("actual"),
  amount_minor: z.number().int().min(0).safe(),
  currency: currencySchema.default("INR"),
  category_name: z.string().trim().min(1).max(60).default("General"),
  payment_method: z.string().trim().min(1).max(40).default("upi"),
  merchant_or_title: z.string().trim().min(1).max(140),
  notes: z.string().trim().max(1000).default(""),
  source_module: z
    .enum(["manual", "ration", "recurring", "ai", "savings"])
    .default("manual"),
  source_id: entityIdSchema.nullable().optional(),
  receipt_path: receiptPathSchema.nullable().optional(),
  occurred_at: z.string().datetime().optional(),
};

export const createTransactionSchema = z
  .object(baseTransactionFields)
  .superRefine((val, ctx) => {
    if (val.type === "transfer") {
      if (!val.wallet_id) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["wallet_id"],
          message: "Source wallet is required for transfers.",
        });
      }
      if (!val.destination_wallet_id) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["destination_wallet_id"],
          message: "Destination wallet is required for transfers.",
        });
      }
      if (
        val.wallet_id &&
        val.destination_wallet_id &&
        val.wallet_id === val.destination_wallet_id
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["destination_wallet_id"],
          message: "Destination wallet must differ from source wallet.",
        });
      }
    }
  });

export const updateTransactionSchema = z
  .object({
    ...baseTransactionFields,
    expected_updated_at: z.string().datetime().optional(),
  })
  .partial()
  .superRefine((val, ctx) => {
    if (
      val.wallet_id &&
      val.destination_wallet_id &&
      val.wallet_id === val.destination_wallet_id
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["destination_wallet_id"],
        message: "Destination wallet must differ from source wallet.",
      });
    }
  });

export const createRecurringSchema = z.object({
  wallet_id: entityIdSchema.nullable().optional(),
  budget_id: entityIdSchema.nullable().optional(),
  type: z.enum(["income", "expense"]),
  amount_minor: z.number().int().positive().safe(),
  currency: currencySchema.default("INR"),
  title: z.string().trim().min(1).max(120),
  category_name: z.string().trim().min(1).max(60).default("Bills"),
  rrule_text: z.string().trim().min(5).max(300),
  timezone: z.string().trim().min(2).max(80).default("Asia/Kolkata"),
  next_run_at: z.string().datetime(),
});
