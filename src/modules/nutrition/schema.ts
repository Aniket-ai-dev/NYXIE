import { z } from "zod";
import { entityIdSchema } from "@/lib/validation/ids";
import { rationUnitSchema } from "@/modules/ration/schema";

export const mealSlotSchema = z.enum(["breakfast", "lunch", "dinner", "snack"]);

export const createFoodItemSchema = z.object({
  name: z.string().trim().min(1).max(120),
  serving_size: z.number().positive().max(10000).default(100),
  serving_unit: z.string().trim().min(1).max(30).default("g"),
  calories: z.number().min(0).max(10000),
  protein_g: z.number().min(0).max(1000),
  carbs_g: z.number().min(0).max(1000),
  fat_g: z.number().min(0).max(1000),
  is_estimated: z.boolean().default(true),
  source_note: z.string().trim().max(240).default("User-entered estimate"),
});

export const createMealSchema = z.object({
  title: z.string().trim().min(1).max(140),
  meal_slot: mealSlotSchema.default("lunch"),
  planned_date_local: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().trim().max(1000).default(""),
  ingredients_json: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(120),
        quantity: z.number().positive().max(10000).default(1),
        unit: rationUnitSchema.default("g"),
      })
    )
    .default([]),
});

export const createMealEntrySchema = z.object({
  food_item_id: entityIdSchema.nullable().optional(),
  meal_id: entityIdSchema.nullable().optional(),
  food_name: z.string().trim().min(1).max(140),
  meal_slot: mealSlotSchema.default("lunch"),
  servings: z.number().positive().max(100).default(1),
  calories: z.number().min(0).max(20000),
  protein_g: z.number().min(0).max(2000),
  carbs_g: z.number().min(0).max(2000),
  fat_g: z.number().min(0).max(2000),
  is_estimated: z.boolean().default(true),
  logged_at: z.string().datetime().optional(),
});

export const updateNutritionGoalsSchema = z.object({
  daily_calories: z.number().positive().max(20000),
  daily_protein_g: z.number().min(0).max(1000),
  daily_carbs_g: z.number().min(0).max(1500),
  daily_fat_g: z.number().min(0).max(1000),
});

export const mealToShoppingListSchema = z.object({
  meal_id: entityIdSchema,
  shopping_list_id: entityIdSchema.optional(),
  new_list_title: z.string().trim().min(1).max(120).optional(),
});
