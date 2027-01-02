import { z } from "zod";
import { entityIdSchema } from "@/lib/validation/ids";

export const rationUnitSchema = z.enum([
  "kg",
  "g",
  "litre",
  "ml",
  "packet",
  "piece",
  "dozen",
  "custom",
]);

export const createProductSchema = z.object({
  name: z.string().trim().min(1).max(120),
  category: z.string().trim().min(1).max(60).default("Pantry"),
  default_unit: rationUnitSchema.default("kg"),
  custom_unit_label: z.string().trim().max(40).nullable().optional(),
  default_quantity: z.number().positive().max(10000).default(1),
  is_frequent: z.boolean().default(false),
  notes: z.string().trim().max(500).default(""),
  initial_unit_price_minor: z.number().int().min(0).safe().optional(),
  store_name: z.string().trim().max(80).default(""),
});

export const recordPriceSchema = z.object({
  unit_price_minor: z.number().int().min(0).safe(),
  unit: rationUnitSchema.default("kg"),
  quantity_basis: z.number().positive().max(10000).default(1),
  store_name: z.string().trim().max(80).default(""),
});

export const createShoppingListSchema = z.object({
  title: z.string().trim().min(1).max(120),
  list_type: z.enum(["monthly_ration", "weekly", "custom"]).default("monthly_ration"),
  is_template: z.boolean().default(false),
  target_budget_id: entityIdSchema.nullable().optional(),
  target_wallet_id: entityIdSchema.nullable().optional(),
  clone_from_list_id: entityIdSchema.optional(),
});

export const addShoppingItemSchema = z.object({
  product_id: entityIdSchema.nullable().optional(),
  item_name: z.string().trim().min(1).max(120),
  category: z.string().trim().min(1).max(60).default("Groceries"),
  quantity: z.number().positive().max(10000).default(1),
  unit: rationUnitSchema.default("kg"),
  estimated_unit_price_minor: z.number().int().min(0).safe().default(0),
  notes: z.string().trim().max(500).default(""),
});

export const updateShoppingItemSchema = z.object({
  itemId: entityIdSchema,
  status: z.enum(["planned", "in_cart", "purchased", "skipped"]).optional(),
  quantity: z.number().positive().max(10000).optional(),
  estimated_unit_price_minor: z.number().int().min(0).safe().optional(),
  actual_unit_price_minor: z.number().int().min(0).safe().nullable().optional(),
});

export const confirmPurchaseSchema = z.object({
  actual_total_minor: z.number().int().min(0).safe(),
  wallet_id: entityIdSchema.nullable().optional(),
  budget_id: entityIdSchema.nullable().optional(),
  payment_method: z.string().trim().min(1).max(40).default("upi"),
  currency: z.string().trim().length(3).default("INR"),
  item_actuals: z
    .array(
      z.object({
        item_id: entityIdSchema,
        quantity: z.number().positive().max(10000).optional(),
        actual_unit_price_minor: z.number().int().min(0).safe(),
        purchased: z.boolean(),
      })
    )
    .optional(),
});
