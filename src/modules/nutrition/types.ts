export type MealSlot = "breakfast" | "lunch" | "dinner" | "snack";

export interface MealIngredient {
  name: string;
  quantity: number;
  unit: "kg" | "g" | "litre" | "ml" | "packet" | "piece" | "dozen" | "custom";
}

export interface FoodItemRow {
  id: string;
  user_id: string;
  name: string;
  serving_size: number;
  serving_unit: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  is_estimated: boolean;
  source_note: string;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}

export interface MealRow {
  id: string;
  user_id: string;
  title: string;
  meal_slot: MealSlot;
  planned_date_local: string;
  notes: string;
  ingredients_json: MealIngredient[];
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}

export interface MealEntryRow {
  id: string;
  user_id: string;
  food_item_id: string | null;
  meal_id: string | null;
  food_name: string;
  meal_slot: MealSlot;
  servings: number;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  is_estimated: boolean;
  logged_at: string;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}

export interface NutritionGoalsRow {
  id: string;
  user_id: string;
  daily_calories: number;
  daily_protein_g: number;
  daily_carbs_g: number;
  daily_fat_g: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface NutritionLogRow {
  id: string;
  user_id: string;
  log_date_local: string;
  total_calories: number;
  total_protein_g: number;
  total_carbs_g: number;
  total_fat_g: number;
  water_ml: number;
  notes: string;
  created_at: string;
  updated_at: string;
}
