import crypto from "node:crypto";
import { z } from "zod";
import { tool } from "ai";
import type { ModuleKey } from "@/lib/config";
import { formatMinorCurrency } from "@/lib/money";
import { AppHttpError } from "@/lib/security/sanitize";
import { entityIdSchema } from "@/lib/validation/ids";
import {
  listBudgets,
  listRecurringTransactions,
  listTransactions,
  listWallets,
} from "@/modules/finance/service";
import { listGoalsWithMilestones } from "@/modules/goals/service";
import { listHabitsWithLogs } from "@/modules/habits/service";
import { getNotificationPreferences } from "@/modules/notifications/scheduler";
import {
  getNutritionGoals,
  listFoodItems,
  listMealEntries,
  listMeals,
} from "@/modules/nutrition/service";
import {
  listProducts,
  listShoppingLists,
} from "@/modules/ration/service";
import { computeShoppingListTotals } from "@/modules/ration/units";
import {
  reminderCategorySchema,
  rruleStringSchema,
  taskColorTagSchema,
  timezoneSchema,
} from "@/modules/routine/schema";
import {
  listReminders,
  listRoutines,
  listTasks,
} from "@/modules/routine/service";
import { getUserIdentityBundle } from "@/services/database/identity";
import type {
  AiConsentScopes,
  PendingAiMutationType,
  PendingConfirmationAction,
} from "./types";

const DEFAULT_CLOSED_CONSENT: AiConsentScopes = {
  nutrition: false,
  wellness: false,
  reflections: false,
  finance: false,
};

const rationUnitEnum = z.enum([
  "kg",
  "g",
  "litre",
  "ml",
  "packet",
  "piece",
  "dozen",
  "custom",
]);

const mealSlotEnum = z.enum(["breakfast", "lunch", "dinner", "snack"]);
const hhmmSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:mm 24-hour format.");
const localDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const isoDatetimeSchema = z
  .string()
  .trim()
  .min(10)
  .max(40)
  .refine(
    (v) => /^\d{4}-\d{2}-\d{2}T/.test(v) && !Number.isNaN(Date.parse(v)),
    "Use a valid ISO-8601 datetime string."
  )
  .describe("ISO-8601 UTC datetime, e.g. 2026-12-27T10:30:00.000Z");

// ============================================================================
// Zod Input Schemas for Full-Feature AI Tools
// (Note: userId is NEVER an accepted argument; it is strictly bound server-side.)
// ============================================================================

export const aiToolSchemas = {
  // --- Read / Context Tools ---
  get_workspace_overview: z.object({
    scope: z.string().trim().max(40).optional(),
  }),
  get_budget_summary: z.object({
    budget_id: entityIdSchema.optional(),
  }),
  get_recent_transactions: z.object({
    limit: z.number().int().min(1).max(30).default(10),
    status: z.enum(["planned", "reserved", "actual", "cancelled"]).optional(),
  }),
  get_shopping_list: z.object({
    list_id: entityIdSchema.optional(),
  }),
  suggest_grocery_items: z.object({
    keyword: z.string().trim().max(80).optional(),
  }),
  get_tasks: z.object({
    status: z
      .enum(["todo", "in_progress", "completed", "snoozed", "archived"])
      .optional(),
    limit: z.number().int().min(1).max(40).default(20),
  }),
  get_routines: z.object({
    include_paused: z.boolean().default(true),
  }),
  get_reminders: z.object({
    status: z.enum(["active", "snoozed", "completed", "dismissed"]).optional(),
  }),
  get_habit_summary: z.object({
    include_archived: z.boolean().default(false),
  }),
  get_goal_progress: z.object({
    status: z.enum(["active", "completed", "paused", "archived"]).optional(),
  }),
  get_recurring_transactions: z.object({
    scope: z.string().trim().max(40).optional(),
  }),
  get_nutrition_summary: z.object({
    scope: z.string().trim().max(40).optional(),
  }),
  get_notification_preferences: z.object({
    scope: z.string().trim().max(40).optional(),
  }),

  // --- Draft-only Suggestion Helpers ---
  suggest_transaction: z.object({
    title: z.string().trim().min(1).max(140),
    amount_minor: z.number().int().min(0).max(1_000_000_000),
    type: z.enum(["income", "expense", "transfer"]).default("expense"),
    category_name: z.string().trim().min(1).max(60).default("General"),
    currency: z.string().trim().length(3).default("INR"),
  }),
  suggest_task: z.object({
    title: z.string().trim().min(1).max(160),
    priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
    estimated_minutes: z.number().int().min(5).max(480).default(30),
  }),

  // --- Schedule & Notification Preferences ---
  update_schedule_preferences: z.object({
    wake_time_local: hhmmSchema.optional(),
    sleep_time_local: hhmmSchema.optional(),
    timezone: timezoneSchema.optional(),
    currency: z.string().trim().length(3).optional(),
    monthly_budget_target_minor: z
      .number()
      .int()
      .min(0)
      .max(1_000_000_000)
      .optional(),
    enabled_modules: z
      .object({
        finance: z.boolean().optional(),
        ration: z.boolean().optional(),
        nutrition: z.boolean().optional(),
        routine: z.boolean().optional(),
        habits: z.boolean().optional(),
        goals: z.boolean().optional(),
        ai: z.boolean().optional(),
      })
      .optional(),
  }),
  update_notification_preferences: z.object({
    push_enabled: z.boolean().optional(),
    in_app_enabled: z.boolean().optional(),
    quiet_hours_enabled: z.boolean().optional(),
    quiet_start_local: hhmmSchema.optional(),
    quiet_end_local: hhmmSchema.optional(),
    daily_summary_enabled: z.boolean().optional(),
    daily_summary_time_local: hhmmSchema.optional(),
    timezone: timezoneSchema.optional(),
  }),

  // --- Routines & Steps ---
  create_routine: z.object({
    title: z.string().trim().min(1).max(140),
    description: z.string().trim().max(1000).default(""),
    start_time_local: hhmmSchema.default("07:00"),
    rrule_text: rruleStringSchema.default("FREQ=DAILY;INTERVAL=1"),
    timezone: timezoneSchema.default("Asia/Kolkata"),
    is_paused: z.boolean().default(false),
    steps: z
      .array(
        z.object({
          title: z.string().trim().min(1).max(140),
          duration_minutes: z.number().int().min(0).max(720).default(15),
          time_offset_minutes: z.number().int().min(0).max(1440).optional(),
          notes: z.string().trim().max(500).default(""),
        })
      )
      .max(25)
      .default([]),
  }),
  update_routine: z.object({
    routine_id: z.string().min(1),
    title: z.string().trim().min(1).max(140).optional(),
    description: z.string().trim().max(1000).optional(),
    start_time_local: hhmmSchema.optional(),
    rrule_text: rruleStringSchema.optional(),
    timezone: timezoneSchema.optional(),
    is_paused: z.boolean().optional(),
  }),
  delete_routine: z.object({
    routine_id: z.string().min(1),
  }),
  add_routine_step: z.object({
    routine_id: z.string().min(1),
    title: z.string().trim().min(1).max(140),
    duration_minutes: z.number().int().min(0).max(720).default(15),
    time_offset_minutes: z.number().int().min(0).max(1440).default(0),
    notes: z.string().trim().max(500).default(""),
  }),
  update_routine_step: z.object({
    routine_id: z.string().min(1),
    step_id: z.string().min(1),
    title: z.string().trim().min(1).max(140).optional(),
    duration_minutes: z.number().int().min(0).max(720).optional(),
    time_offset_minutes: z.number().int().min(0).max(1440).optional(),
    notes: z.string().trim().max(500).optional(),
    last_completed_date_local: localDateSchema.nullable().optional(),
  }),
  delete_routine_step: z.object({
    routine_id: z.string().min(1),
    step_id: z.string().min(1),
  }),

  // --- Tasks ---
  create_task: z.object({
    title: z.string().trim().min(1).max(160),
    category: z.string().trim().min(1).max(60).default("Personal"),
    priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
    status: z
      .enum(["todo", "in_progress", "completed", "snoozed"])
      .default("todo"),
    due_at: isoDatetimeSchema.nullable().optional(),
    start_at: isoDatetimeSchema.nullable().optional(),
    end_at: isoDatetimeSchema.nullable().optional(),
    estimated_minutes: z.number().int().min(0).max(1440).nullable().optional(),
    rrule_text: rruleStringSchema.nullable().optional(),
    timezone: timezoneSchema.default("Asia/Kolkata"),
    color_tag: taskColorTagSchema.nullable().optional(),
    checklist: z
      .array(
        z.object({
          label: z.string().trim().min(1).max(160),
          done: z.boolean().default(false),
        })
      )
      .max(20)
      .optional(),
    notes: z.string().trim().max(1000).default(""),
  }),
  update_task: z.object({
    task_id: z.string().min(1),
    title: z.string().trim().min(1).max(160).optional(),
    category: z.string().trim().min(1).max(60).optional(),
    priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
    status: z
      .enum(["todo", "in_progress", "completed", "snoozed", "archived"])
      .optional(),
    due_at: isoDatetimeSchema.nullable().optional(),
    start_at: isoDatetimeSchema.nullable().optional(),
    end_at: isoDatetimeSchema.nullable().optional(),
    estimated_minutes: z.number().int().min(0).max(1440).nullable().optional(),
    rrule_text: rruleStringSchema.nullable().optional(),
    color_tag: taskColorTagSchema.nullable().optional(),
    notes: z.string().trim().max(1000).optional(),
  }),
  delete_task: z.object({
    task_id: z.string().min(1),
  }),

  // --- Reminders ---
  create_reminder: z.object({
    title: z.string().trim().min(1).max(160),
    category: reminderCategorySchema.default("task"),
    remind_at: isoDatetimeSchema,
    rrule_text: rruleStringSchema.nullable().optional(),
    timezone: timezoneSchema.default("Asia/Kolkata"),
    notes: z.string().trim().max(500).default(""),
    related_entity_type: z.string().trim().max(60).nullable().optional(),
    related_entity_id: entityIdSchema.nullable().optional(),
  }),
  update_reminder: z.object({
    reminder_id: z.string().min(1),
    title: z.string().trim().min(1).max(160).optional(),
    category: reminderCategorySchema.optional(),
    remind_at: isoDatetimeSchema.optional(),
    rrule_text: rruleStringSchema.nullable().optional(),
    status: z.enum(["active", "snoozed", "completed", "dismissed"]).optional(),
    notes: z.string().trim().max(500).optional(),
  }),
  delete_reminder: z.object({
    reminder_id: z.string().min(1),
  }),

  // --- Habits ---
  create_habit: z.object({
    title: z.string().trim().min(1).max(140),
    description: z.string().trim().max(500).default(""),
    tracking_type: z.enum(["boolean", "numeric", "duration"]).default("boolean"),
    target_value: z.number().positive().max(10000).default(1),
    unit_label: z.string().trim().min(1).max(30).default("check"),
    rrule_text: rruleStringSchema.default("FREQ=DAILY;INTERVAL=1"),
    timezone: timezoneSchema.default("Asia/Kolkata"),
  }),
  update_habit: z.object({
    habit_id: z.string().min(1),
    title: z.string().trim().min(1).max(140).optional(),
    description: z.string().trim().max(500).optional(),
    tracking_type: z.enum(["boolean", "numeric", "duration"]).optional(),
    target_value: z.number().positive().max(10000).optional(),
    unit_label: z.string().trim().min(1).max(30).optional(),
    rrule_text: rruleStringSchema.optional(),
    is_archived: z.boolean().optional(),
  }),
  delete_habit: z.object({
    habit_id: z.string().min(1),
  }),
  log_habit: z.object({
    habit_id: z.string().min(1),
    log_date_local: localDateSchema,
    completed: z.boolean().default(true),
    numeric_value: z.number().min(0).max(100000).default(0),
    duration_minutes: z.number().int().min(0).max(1440).default(0),
    notes: z.string().trim().max(500).default(""),
  }),

  // --- Goals ---
  create_goal: z.object({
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
    deadline: localDateSchema.nullable().optional(),
    milestones: z
      .array(
        z.object({
          title: z.string().trim().min(1).max(160),
          target_value: z.number().min(0).max(1_000_000_000).default(0),
        })
      )
      .max(20)
      .optional(),
  }),
  update_goal: z.object({
    goal_id: z.string().min(1),
    title: z.string().trim().min(1).max(160).optional(),
    description: z.string().trim().max(1000).optional(),
    category: z
      .enum([
        "financial",
        "fitness",
        "learning",
        "productivity",
        "personal",
        "custom",
      ])
      .optional(),
    target_value: z.number().positive().max(1_000_000_000).optional(),
    current_value: z.number().min(0).max(1_000_000_000).optional(),
    unit_label: z.string().trim().min(1).max(30).optional(),
    deadline: localDateSchema.nullable().optional(),
    status: z.enum(["active", "completed", "paused", "archived"]).optional(),
  }),
  delete_goal: z.object({
    goal_id: z.string().min(1),
  }),
  add_goal_milestone: z.object({
    goal_id: z.string().min(1),
    title: z.string().trim().min(1).max(160),
    target_value: z.number().min(0).max(1_000_000_000).default(0),
  }),
  toggle_goal_milestone: z.object({
    goal_id: z.string().min(1),
    milestone_id: z.string().min(1),
    is_completed: z.boolean(),
  }),

  // --- Finance ---
  create_wallet: z.object({
    name: z.string().trim().min(1).max(80),
    type: z
      .enum(["cash", "bank", "upi", "card", "savings", "other"])
      .default("bank"),
    currency: z.string().trim().length(3).default("INR"),
    opening_balance_minor: z
      .number()
      .int()
      .min(-1_000_000_000)
      .max(1_000_000_000)
      .default(0),
  }),
  create_budget: z.object({
    name: z.string().trim().min(1).max(100),
    period_type: z.enum(["monthly", "custom"]).default("monthly"),
    period_start: localDateSchema,
    period_end: localDateSchema,
    total_limit_minor: z.number().int().min(0).max(1_000_000_000),
    currency: z.string().trim().length(3).default("INR"),
    alert_threshold_pct: z.number().int().min(1).max(100).default(80),
    categories: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(60),
          allocated_minor: z.number().int().min(0).max(1_000_000_000),
          color: z.string().trim().max(20).default("#A93420"),
        })
      )
      .optional(),
  }),
  update_budget: z.object({
    budget_id: z.string().min(1),
    name: z.string().trim().min(1).max(100).optional(),
    total_limit_minor: z.number().int().min(0).max(1_000_000_000).optional(),
    period_start: localDateSchema.optional(),
    period_end: localDateSchema.optional(),
    alert_threshold_pct: z.number().int().min(1).max(100).optional(),
  }),
  delete_budget: z.object({
    budget_id: z.string().min(1),
  }),
  create_transaction: z.object({
    merchant_or_title: z.string().trim().min(1).max(140),
    amount_minor: z.number().int().min(0).max(1_000_000_000),
    type: z.enum(["income", "expense", "transfer"]).default("expense"),
    status: z.enum(["planned", "reserved", "actual"]).default("actual"),
    category_name: z.string().trim().min(1).max(60).default("General"),
    payment_method: z.string().trim().min(1).max(40).default("upi"),
    currency: z.string().trim().length(3).default("INR"),
    wallet_id: entityIdSchema.nullable().optional(),
    destination_wallet_id: entityIdSchema.nullable().optional(),
    budget_id: entityIdSchema.nullable().optional(),
    occurred_at: isoDatetimeSchema.optional(),
    notes: z.string().trim().max(500).default(""),
  }),
  update_transaction: z.object({
    transaction_id: z.string().min(1),
    merchant_or_title: z.string().trim().min(1).max(140).optional(),
    amount_minor: z.number().int().min(0).max(1_000_000_000).optional(),
    type: z.enum(["income", "expense", "transfer"]).optional(),
    status: z.enum(["planned", "reserved", "actual", "cancelled"]).optional(),
    category_name: z.string().trim().min(1).max(60).optional(),
    payment_method: z.string().trim().min(1).max(40).optional(),
    wallet_id: entityIdSchema.nullable().optional(),
    destination_wallet_id: entityIdSchema.nullable().optional(),
    budget_id: entityIdSchema.nullable().optional(),
    occurred_at: isoDatetimeSchema.optional(),
    notes: z.string().trim().max(500).optional(),
  }),
  delete_transaction: z.object({
    transaction_id: z.string().min(1),
  }),
  create_recurring_transaction: z.object({
    title: z.string().trim().min(1).max(120),
    type: z.enum(["income", "expense"]).default("expense"),
    amount_minor: z.number().int().positive().max(1_000_000_000),
    currency: z.string().trim().length(3).default("INR"),
    category_name: z.string().trim().min(1).max(60).default("Bills"),
    rrule_text: rruleStringSchema.default("FREQ=MONTHLY;INTERVAL=1"),
    timezone: timezoneSchema.default("Asia/Kolkata"),
    next_run_at: isoDatetimeSchema,
    wallet_id: z.string().min(1).nullable().optional(),
    budget_id: z.string().min(1).nullable().optional(),
  }),
  update_recurring_transaction: z.object({
    recurring_id: z.string().min(1),
    title: z.string().trim().min(1).max(120).optional(),
    amount_minor: z.number().int().positive().max(1_000_000_000).optional(),
    category_name: z.string().trim().min(1).max(60).optional(),
    rrule_text: rruleStringSchema.optional(),
    next_run_at: isoDatetimeSchema.optional(),
    is_active: z.boolean().optional(),
  }),
  delete_recurring_transaction: z.object({
    recurring_id: z.string().min(1),
  }),

  // --- Ration & Groceries ---
  create_product: z.object({
    name: z.string().trim().min(1).max(120),
    category: z.string().trim().min(1).max(60).default("Pantry"),
    default_unit: rationUnitEnum.default("kg"),
    default_quantity: z.number().positive().max(10000).default(1),
    is_frequent: z.boolean().default(true),
    initial_unit_price_minor: z
      .number()
      .int()
      .min(0)
      .max(1_000_000_000)
      .optional(),
    store_name: z.string().trim().max(80).default(""),
    notes: z.string().trim().max(500).default(""),
  }),
  update_product: z.object({
    product_id: z.string().min(1),
    name: z.string().trim().min(1).max(120).optional(),
    category: z.string().trim().min(1).max(60).optional(),
    default_unit: rationUnitEnum.optional(),
    default_quantity: z.number().positive().max(10000).optional(),
    is_frequent: z.boolean().optional(),
    notes: z.string().trim().max(500).optional(),
  }),
  delete_product: z.object({
    product_id: z.string().min(1),
  }),
  record_product_price: z.object({
    product_id: z.string().min(1),
    unit_price_minor: z.number().int().min(0).max(1_000_000_000),
    unit: rationUnitEnum.default("kg"),
    quantity_basis: z.number().positive().max(10000).default(1),
    store_name: z.string().trim().max(80).default(""),
  }),
  create_shopping_list: z.object({
    title: z.string().trim().min(1).max(120),
    list_type: z.enum(["monthly_ration", "weekly", "custom"]).default("weekly"),
    is_template: z.boolean().default(false),
    target_budget_id: z.string().min(1).nullable().optional(),
    target_wallet_id: z.string().min(1).nullable().optional(),
    items: z
      .array(
        z.object({
          item_name: z.string().trim().min(1).max(120),
          category: z.string().trim().min(1).max(60).default("Groceries"),
          quantity: z.number().positive().max(10000).default(1),
          unit: rationUnitEnum.default("kg"),
          estimated_unit_price_minor: z
            .number()
            .int()
            .min(0)
            .max(1_000_000_000)
            .default(0),
        })
      )
      .min(1)
      .max(40),
  }),
  add_shopping_list_items: z.object({
    list_id: z.string().min(1),
    items: z
      .array(
        z.object({
          item_name: z.string().trim().min(1).max(120),
          category: z.string().trim().min(1).max(60).default("Groceries"),
          quantity: z.number().positive().max(10000).default(1),
          unit: rationUnitEnum.default("kg"),
          estimated_unit_price_minor: z
            .number()
            .int()
            .min(0)
            .max(1_000_000_000)
            .default(0),
        })
      )
      .min(1)
      .max(40),
  }),
  update_shopping_list_item: z.object({
    list_id: z.string().min(1),
    item_id: z.string().min(1),
    status: z.enum(["planned", "in_cart", "purchased", "skipped"]).optional(),
    quantity: z.number().positive().max(10000).optional(),
    estimated_unit_price_minor: z
      .number()
      .int()
      .min(0)
      .max(1_000_000_000)
      .optional(),
  }),
  delete_shopping_list_item: z.object({
    list_id: z.string().min(1),
    item_id: z.string().min(1),
  }),
  delete_shopping_list: z.object({
    list_id: z.string().min(1),
  }),
  confirm_shopping_list_purchase: z.object({
    list_id: z.string().min(1),
    actual_total_minor: z.number().int().min(0).max(1_000_000_000),
    wallet_id: z.string().min(1).nullable().optional(),
    budget_id: z.string().min(1).nullable().optional(),
    currency: z.string().trim().length(3).default("INR"),
  }),

  // --- Nutrition ---
  create_food_item: z.object({
    name: z.string().trim().min(1).max(120),
    serving_size: z.number().positive().max(10000).default(1),
    serving_unit: z.string().trim().min(1).max(30).default("serving"),
    calories: z.number().min(0).max(10000),
    protein_g: z.number().min(0).max(1000).default(0),
    carbs_g: z.number().min(0).max(1000).default(0),
    fat_g: z.number().min(0).max(1000).default(0),
    is_estimated: z.boolean().default(true),
    source_note: z.string().trim().max(240).default("AI schedule entry"),
  }),
  update_food_item: z.object({
    food_id: z.string().min(1),
    name: z.string().trim().min(1).max(120).optional(),
    calories: z.number().min(0).max(10000).optional(),
    protein_g: z.number().min(0).max(1000).optional(),
    carbs_g: z.number().min(0).max(1000).optional(),
    fat_g: z.number().min(0).max(1000).optional(),
  }),
  delete_food_item: z.object({
    food_id: z.string().min(1),
  }),
  create_meal: z.object({
    title: z.string().trim().min(1).max(140),
    meal_slot: mealSlotEnum.default("lunch"),
    planned_date_local: localDateSchema,
    notes: z.string().trim().max(1000).default(""),
    ingredients_json: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(120),
          quantity: z.number().positive().max(10000).default(1),
          unit: rationUnitEnum.default("g"),
        })
      )
      .default([]),
    push_to_shopping_list: z.boolean().default(false),
    shopping_list_id: z.string().min(1).optional(),
  }),
  update_meal: z.object({
    meal_id: z.string().min(1),
    title: z.string().trim().min(1).max(140).optional(),
    meal_slot: mealSlotEnum.optional(),
    planned_date_local: localDateSchema.optional(),
    notes: z.string().trim().max(1000).optional(),
    ingredients_json: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(120),
          quantity: z.number().positive().max(10000).default(1),
          unit: rationUnitEnum.default("g"),
        })
      )
      .optional(),
  }),
  delete_meal: z.object({
    meal_id: z.string().min(1),
  }),
  log_meal_entry: z.object({
    food_name: z.string().trim().min(1).max(140),
    meal_slot: mealSlotEnum.default("lunch"),
    servings: z.number().positive().max(100).default(1),
    calories: z.number().min(0).max(20000),
    protein_g: z.number().min(0).max(2000).default(0),
    carbs_g: z.number().min(0).max(2000).default(0),
    fat_g: z.number().min(0).max(2000).default(0),
    is_estimated: z.boolean().default(true),
    logged_at: isoDatetimeSchema.optional(),
  }),
  update_meal_entry: z.object({
    entry_id: z.string().min(1),
    food_name: z.string().trim().min(1).max(140).optional(),
    meal_slot: mealSlotEnum.optional(),
    servings: z.number().positive().max(100).optional(),
    calories: z.number().min(0).max(20000).optional(),
    protein_g: z.number().min(0).max(2000).optional(),
    carbs_g: z.number().min(0).max(2000).optional(),
    fat_g: z.number().min(0).max(2000).optional(),
  }),
  delete_meal_entry: z.object({
    entry_id: z.string().min(1),
  }),
  update_nutrition_goals: z.object({
    daily_calories: z.number().positive().max(20000),
    daily_protein_g: z.number().min(0).max(1000).default(75),
    daily_carbs_g: z.number().min(0).max(1500).default(250),
    daily_fat_g: z.number().min(0).max(1000).default(65),
  }),
  push_meal_to_shopping_list: z.object({
    meal_id: z.string().min(1),
    shopping_list_id: z.string().min(1).optional(),
    new_list_title: z.string().trim().min(1).max(120).optional(),
  }),
} as const;

export type AiToolName = keyof typeof aiToolSchemas;

export function getMutationMeta(toolName: PendingAiMutationType): {
  moduleKey?: ModuleKey;
  targetHref: string;
} {
  switch (toolName) {
    case "update_schedule_preferences":
      return { targetHref: "/settings" };
    case "update_notification_preferences":
      return { targetHref: "/notifications" };
    case "create_routine":
    case "update_routine":
    case "delete_routine":
    case "add_routine_step":
    case "update_routine_step":
    case "delete_routine_step":
      return { moduleKey: "routine", targetHref: "/routines" };
    case "create_task":
    case "update_task":
    case "delete_task":
      return { moduleKey: "routine", targetHref: "/tasks" };
    case "create_reminder":
    case "update_reminder":
    case "delete_reminder":
      return { moduleKey: "routine", targetHref: "/reminders" };
    case "create_habit":
    case "update_habit":
    case "delete_habit":
    case "log_habit":
      return { moduleKey: "habits", targetHref: "/habits" };
    case "create_goal":
    case "update_goal":
    case "delete_goal":
    case "add_goal_milestone":
    case "toggle_goal_milestone":
      return { moduleKey: "goals", targetHref: "/goals" };
    case "create_wallet":
    case "create_recurring_transaction":
    case "update_recurring_transaction":
    case "delete_recurring_transaction":
      return { moduleKey: "finance", targetHref: "/finance" };
    case "create_budget":
    case "update_budget":
    case "delete_budget":
      return { moduleKey: "finance", targetHref: "/finance/budgets" };
    case "create_transaction":
    case "update_transaction":
    case "delete_transaction":
      return { moduleKey: "finance", targetHref: "/finance/transactions" };
    case "create_product":
    case "update_product":
    case "delete_product":
    case "record_product_price":
      return { moduleKey: "ration", targetHref: "/ration/products" };
    case "create_shopping_list":
    case "add_shopping_list_items":
    case "update_shopping_list_item":
    case "delete_shopping_list_item":
    case "delete_shopping_list":
    case "confirm_shopping_list_purchase":
      return { moduleKey: "ration", targetHref: "/ration/lists" };
    case "create_food_item":
    case "update_food_item":
    case "delete_food_item":
    case "log_meal_entry":
    case "update_meal_entry":
    case "delete_meal_entry":
    case "update_nutrition_goals":
      return { moduleKey: "nutrition", targetHref: "/nutrition" };
    case "create_meal":
    case "update_meal":
    case "delete_meal":
    case "push_meal_to_shopping_list":
      return { moduleKey: "nutrition", targetHref: "/nutrition/planner" };
  }
}

function queuePendingAction(
  pendingCollector: PendingConfirmationAction[],
  toolName: PendingAiMutationType,
  summary: string,
  payload: Record<string, unknown>
) {
  const { moduleKey, targetHref } = getMutationMeta(toolName);
  const pending: PendingConfirmationAction = {
    actionId: crypto.randomUUID(),
    toolName,
    summary,
    payload,
    status: "pending",
    moduleKey,
    targetHref,
  };
  pendingCollector.push(pending);
  return {
    requiresConfirmation: true,
    actionId: pending.actionId,
    preview: pending.summary,
  };
}

/**
 * Executes a validated tool call scoped strictly to `userId`.
 * Mutating tools NEVER write directly to the database here; they validate inputs,
 * check foreign ownership, and push a PendingConfirmationAction for confirmation
 * or auto-apply orchestration at the runAssistantTurn layer.
 */
export async function executeValidatedAiTool(
  userId: string,
  toolName: string,
  rawInput: unknown,
  pendingCollector: PendingConfirmationAction[],
  consentScopes?: AiConsentScopes
): Promise<unknown> {
  if (!(toolName in aiToolSchemas)) {
    throw new AppHttpError(`Unsupported AI tool: ${toolName}`, 400, "UNKNOWN_TOOL");
  }

  const effectiveConsent: AiConsentScopes = {
    nutrition: consentScopes?.nutrition ?? DEFAULT_CLOSED_CONSENT.nutrition,
    wellness: consentScopes?.wellness ?? DEFAULT_CLOSED_CONSENT.wellness,
    reflections: consentScopes?.reflections ?? DEFAULT_CLOSED_CONSENT.reflections,
    finance: consentScopes?.finance ?? DEFAULT_CLOSED_CONSENT.finance,
  };

  // Reject any attempt by prompt injection / client payload to spoof user_id
  if (
    rawInput &&
    typeof rawInput === "object" &&
    "user_id" in rawInput &&
    (rawInput as { user_id?: string }).user_id !== userId
  ) {
    throw new AppHttpError(
      "Cross-user access denied by tool safety boundary.",
      403,
      "FORBIDDEN_TOOL_SCOPE"
    );
  }

  switch (toolName as AiToolName) {
    case "get_workspace_overview": {
      const [
        identity,
        tasks,
        { routines },
        reminders,
        { habits },
        { goals },
        { lists },
        financeCounts,
        nutritionCounts,
      ] = await Promise.all([
        getUserIdentityBundle(userId),
        listTasks(userId),
        listRoutines(userId),
        listReminders(userId),
        listHabitsWithLogs(userId),
        listGoalsWithMilestones(userId),
        listShoppingLists(userId),
        effectiveConsent.finance
          ? Promise.all([listBudgets(userId), listWallets(userId)]).then(
              ([{ budgets }, wallets]) => ({
                budgets: budgets.length,
                wallets: wallets.length,
              })
            )
          : Promise.resolve(null),
        effectiveConsent.nutrition
          ? listMeals(userId).then((meals) => ({ meals: meals.length }))
          : Promise.resolve(null),
      ]);
      return {
        preferences: identity?.preferences ?? null,
        counts: {
          tasks: tasks.length,
          routines: routines.length,
          reminders: reminders.length,
          habits: habits.length,
          goals: goals.length,
          shoppingLists: lists.length,
          ...(financeCounts ?? {}),
          ...(nutritionCounts ?? {}),
        },
        excludedScopes: [
          ...(!effectiveConsent.finance ? ["finance"] : []),
          ...(!effectiveConsent.nutrition ? ["nutrition"] : []),
          ...(!effectiveConsent.wellness ? ["wellness"] : []),
          ...(!effectiveConsent.reflections ? ["reflections"] : []),
        ],
      };
    }

    case "get_budget_summary": {
      if (!effectiveConsent.finance) {
        throw new AppHttpError(
          "Finance data sharing is disabled in AI Settings.",
          403,
          "AI_CONSENT_REQUIRED"
        );
      }
      const args = aiToolSchemas.get_budget_summary.parse(rawInput ?? {});
      const [{ budgets }, txs, wallets] = await Promise.all([
        listBudgets(userId),
        listTransactions(userId),
        listWallets(userId),
      ]);
      const filtered = args.budget_id
        ? budgets.filter((b) => b.id === args.budget_id)
        : budgets;
      return {
        budgets: filtered.map((b) => ({
          ...b,
          snapshot: {
            ...b,
            actualSpendMinor: txs
              .filter(
                (t) =>
                  t.budget_id === b.id &&
                  t.type === "expense" &&
                  t.status === "actual"
              )
              .reduce((acc, t) => acc + t.amount_minor, 0),
          },
        })),
        wallets: wallets.map((w) => ({
          id: w.id,
          name: w.name,
          type: w.type,
          currency: w.currency,
          balanceMinor: w.current_balance_minor,
        })),
      };
    }

    case "get_recent_transactions": {
      if (!effectiveConsent.finance) {
        throw new AppHttpError(
          "Finance data sharing is disabled in AI Settings.",
          403,
          "AI_CONSENT_REQUIRED"
        );
      }
      const args = aiToolSchemas.get_recent_transactions.parse(rawInput ?? {});
      const txs = await listTransactions(userId, { status: args.status });
      return {
        transactions: txs.slice(0, args.limit).map((t) => ({
          id: t.id,
          title: t.merchant_or_title,
          type: t.type,
          status: t.status,
          amountMinor: t.amount_minor,
          currency: t.currency,
          category: t.category_name,
          occurredAt: t.occurred_at,
        })),
      };
    }

    case "get_shopping_list": {
      const args = aiToolSchemas.get_shopping_list.parse(rawInput ?? {});
      const { lists, itemsByList } = await listShoppingLists(userId);
      const selected = args.list_id
        ? lists.filter((l) => l.id === args.list_id)
        : lists.slice(0, 10);
      return {
        lists: selected.map((l) => ({
          id: l.id,
          title: l.title,
          status: l.status,
          listType: l.list_type,
          totals: computeShoppingListTotals(itemsByList[l.id] ?? []),
          items: (itemsByList[l.id] ?? []).map((i) => ({
            id: i.id,
            name: i.item_name,
            quantity: i.quantity,
            unit: i.unit,
            status: i.status,
            estimatedUnitPriceMinor: i.estimated_unit_price_minor,
          })),
        })),
      };
    }

    case "suggest_grocery_items": {
      const args = aiToolSchemas.suggest_grocery_items.parse(rawInput ?? {});
      const { products, prices } = await listProducts(userId);
      const q = args.keyword?.toLowerCase() ?? "";
      const matching = products.filter((p) =>
        q
          ? p.name.toLowerCase().includes(q) ||
            p.category.toLowerCase().includes(q)
          : true
      );
      return {
        basedOnStoredCatalogue: true,
        items: matching.slice(0, 20).map((p) => {
          const latest = prices.find((pr) => pr.product_id === p.id);
          return {
            productId: p.id,
            name: p.name,
            defaultQuantity: p.default_quantity,
            unit: p.default_unit,
            storedUnitPriceMinor: latest?.unit_price_minor ?? null,
          };
        }),
      };
    }

    case "get_tasks": {
      const args = aiToolSchemas.get_tasks.parse(rawInput ?? {});
      const tasks = await listTasks(userId);
      const filtered = args.status
        ? tasks.filter((t) => t.status === args.status)
        : tasks.filter((t) => t.status !== "archived");
      return {
        tasks: filtered.slice(0, args.limit).map((t) => ({
          id: t.id,
          title: t.title,
          category: t.category,
          priority: t.priority,
          status: t.status,
          dueAt: t.due_at,
          startAt: t.start_at,
          endAt: t.end_at,
          estimatedMinutes: t.estimated_minutes,
          rrule: t.rrule_text,
        })),
      };
    }

    case "get_routines": {
      const args = aiToolSchemas.get_routines.parse(rawInput ?? {});
      const { routines, itemsByRoutine } = await listRoutines(userId);
      const visible = args.include_paused
        ? routines
        : routines.filter((r) => !r.is_paused);
      return {
        routines: visible.map((r) => ({
          id: r.id,
          title: r.title,
          startTimeLocal: r.start_time_local,
          rrule: r.rrule_text,
          isPaused: r.is_paused,
          steps: (itemsByRoutine[r.id] ?? []).map((s) => ({
            id: s.id,
            title: s.title,
            durationMinutes: s.duration_minutes,
            timeOffsetMinutes: s.time_offset_minutes,
          })),
        })),
      };
    }

    case "get_reminders": {
      const args = aiToolSchemas.get_reminders.parse(rawInput ?? {});
      const reminders = await listReminders(userId);
      const visible = args.status
        ? reminders.filter((r) => r.status === args.status)
        : reminders;
      return { reminders: visible.slice(0, 30) };
    }

    case "get_habit_summary": {
      const args = aiToolSchemas.get_habit_summary.parse(rawInput ?? {});
      const { habits, logsByHabit } = await listHabitsWithLogs(userId);
      const visible = args.include_archived
        ? habits
        : habits.filter((h) => !h.is_archived);
      return {
        totalHabits: visible.length,
        habits: visible.map((h) => ({
          ...h,
          recentLogs: (logsByHabit[h.id] ?? []).slice(0, 7),
        })),
      };
    }

    case "get_goal_progress": {
      const args = aiToolSchemas.get_goal_progress.parse(rawInput ?? {});
      const { goals, milestonesByGoal } = await listGoalsWithMilestones(userId);
      const visible = args.status
        ? goals.filter((g) => g.status === args.status)
        : goals;
      return {
        goals: visible.map((g) => ({
          ...g,
          milestones: milestonesByGoal[g.id] ?? [],
        })),
      };
    }

    case "get_recurring_transactions": {
      if (!effectiveConsent.finance) {
        throw new AppHttpError(
          "Finance data sharing is disabled in AI Settings.",
          403,
          "AI_CONSENT_REQUIRED"
        );
      }
      const recurring = await listRecurringTransactions(userId);
      return { recurring };
    }

    case "get_nutrition_summary": {
      if (!effectiveConsent.nutrition) {
        throw new AppHttpError(
          "Nutrition data sharing is disabled in AI Settings.",
          403,
          "AI_CONSENT_REQUIRED"
        );
      }
      const [foods, meals, entries, goals] = await Promise.all([
        listFoodItems(userId),
        listMeals(userId),
        listMealEntries(userId),
        getNutritionGoals(userId),
      ]);
      return {
        goals,
        foods: foods.slice(0, 30),
        meals: meals.slice(0, 20),
        recentEntries: entries.slice(0, 20),
      };
    }

    case "get_notification_preferences": {
      return await getNotificationPreferences(userId);
    }

    case "suggest_transaction": {
      const args = aiToolSchemas.suggest_transaction.parse(rawInput);
      return {
        suggestionOnly: true,
        draft: args,
        formattedAmount: formatMinorCurrency(args.amount_minor, args.currency),
      };
    }

    case "suggest_task": {
      const args = aiToolSchemas.suggest_task.parse(rawInput);
      return { suggestionOnly: true, draft: args };
    }

    // --- Mutating Tools (Queue PendingConfirmationAction) ---
    case "update_schedule_preferences": {
      const args = aiToolSchemas.update_schedule_preferences.parse(rawInput);
      const parts: string[] = [];
      if (args.wake_time_local) parts.push(`wake ${args.wake_time_local}`);
      if (args.sleep_time_local) parts.push(`sleep ${args.sleep_time_local}`);
      if (args.timezone) parts.push(`tz ${args.timezone}`);
      if (args.currency) parts.push(`currency ${args.currency.toUpperCase()}`);
      if (args.monthly_budget_target_minor !== undefined) {
        parts.push(`budget target ${args.monthly_budget_target_minor}`);
      }
      if (args.enabled_modules) parts.push("module toggles");
      return queuePendingAction(
        pendingCollector,
        "update_schedule_preferences",
        `Update schedule preferences (${parts.join(", ") || "settings"})`,
        args
      );
    }

    case "update_notification_preferences": {
      const args = aiToolSchemas.update_notification_preferences.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "update_notification_preferences",
        "Update notification & quiet-hours preferences",
        args
      );
    }

    case "create_routine": {
      const args = aiToolSchemas.create_routine.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "create_routine",
        `Create routine "${args.title}" at ${args.start_time_local}${args.steps.length ? ` (${args.steps.length} step(s))` : ""}`,
        args
      );
    }

    case "update_routine": {
      const args = aiToolSchemas.update_routine.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "update_routine",
        `Update routine ${args.title ? `"${args.title}"` : args.routine_id}`,
        args
      );
    }

    case "delete_routine": {
      const args = aiToolSchemas.delete_routine.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "delete_routine",
        `Delete routine ${args.routine_id}`,
        args
      );
    }

    case "add_routine_step": {
      const args = aiToolSchemas.add_routine_step.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "add_routine_step",
        `Add step "${args.title}" (${args.duration_minutes}m) to routine`,
        args
      );
    }

    case "update_routine_step": {
      const args = aiToolSchemas.update_routine_step.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "update_routine_step",
        `Update routine step ${args.title ? `"${args.title}"` : args.step_id}`,
        args
      );
    }

    case "delete_routine_step": {
      const args = aiToolSchemas.delete_routine_step.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "delete_routine_step",
        `Delete routine step ${args.step_id}`,
        args
      );
    }

    case "create_task": {
      const args = aiToolSchemas.create_task.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "create_task",
        `Create ${args.priority} priority task "${args.title}"`,
        args
      );
    }

    case "update_task": {
      const args = aiToolSchemas.update_task.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "update_task",
        `Update task ${args.title ? `"${args.title}"` : args.task_id}${args.status ? ` (${args.status})` : ""}`,
        args
      );
    }

    case "delete_task": {
      const args = aiToolSchemas.delete_task.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "delete_task",
        `Delete task ${args.task_id}`,
        args
      );
    }

    case "create_reminder": {
      const args = aiToolSchemas.create_reminder.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "create_reminder",
        `Schedule ${args.category} reminder "${args.title}" at ${args.remind_at} (${args.timezone})`,
        args
      );
    }

    case "update_reminder": {
      const args = aiToolSchemas.update_reminder.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "update_reminder",
        `Update reminder ${args.title ? `"${args.title}"` : args.reminder_id}`,
        args
      );
    }

    case "delete_reminder": {
      const args = aiToolSchemas.delete_reminder.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "delete_reminder",
        `Delete reminder ${args.reminder_id}`,
        args
      );
    }

    case "create_habit": {
      const args = aiToolSchemas.create_habit.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "create_habit",
        `Create habit "${args.title}" (${args.target_value} ${args.unit_label})`,
        args
      );
    }

    case "update_habit": {
      const args = aiToolSchemas.update_habit.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "update_habit",
        `Update habit ${args.title ? `"${args.title}"` : args.habit_id}`,
        args
      );
    }

    case "delete_habit": {
      const args = aiToolSchemas.delete_habit.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "delete_habit",
        `Delete habit ${args.habit_id}`,
        args
      );
    }

    case "log_habit": {
      const args = aiToolSchemas.log_habit.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "log_habit",
        `Log habit progress on ${args.log_date_local}`,
        args
      );
    }

    case "create_goal": {
      const args = aiToolSchemas.create_goal.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "create_goal",
        `Create ${args.category} goal "${args.title}" (target ${args.target_value} ${args.unit_label})`,
        args
      );
    }

    case "update_goal": {
      const args = aiToolSchemas.update_goal.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "update_goal",
        `Update goal ${args.title ? `"${args.title}"` : args.goal_id}`,
        args
      );
    }

    case "delete_goal": {
      const args = aiToolSchemas.delete_goal.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "delete_goal",
        `Delete goal ${args.goal_id}`,
        args
      );
    }

    case "add_goal_milestone": {
      const args = aiToolSchemas.add_goal_milestone.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "add_goal_milestone",
        `Add milestone "${args.title}" to goal`,
        args
      );
    }

    case "toggle_goal_milestone": {
      const args = aiToolSchemas.toggle_goal_milestone.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "toggle_goal_milestone",
        `${args.is_completed ? "Complete" : "Reopen"} goal milestone`,
        args
      );
    }

    case "create_wallet": {
      const args = aiToolSchemas.create_wallet.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "create_wallet",
        `Create ${args.type} wallet "${args.name}" (${formatMinorCurrency(args.opening_balance_minor, args.currency)})`,
        args
      );
    }

    case "create_budget": {
      const args = aiToolSchemas.create_budget.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "create_budget",
        `Create ${args.period_type} budget "${args.name}" (${formatMinorCurrency(args.total_limit_minor, args.currency)})`,
        args
      );
    }

    case "update_budget": {
      const args = aiToolSchemas.update_budget.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "update_budget",
        `Update budget ${args.name ? `"${args.name}"` : args.budget_id}`,
        args
      );
    }

    case "delete_budget": {
      const args = aiToolSchemas.delete_budget.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "delete_budget",
        `Delete budget ${args.budget_id}`,
        args
      );
    }

    case "create_transaction": {
      const args = aiToolSchemas.create_transaction.parse(rawInput);
      if (args.wallet_id) {
        const wallets = await listWallets(userId);
        if (!wallets.some((w) => w.id === args.wallet_id)) {
          throw new AppHttpError("Referenced wallet not found.", 404, "NOT_FOUND");
        }
      }
      if (args.budget_id) {
        const { budgets } = await listBudgets(userId);
        if (!budgets.some((b) => b.id === args.budget_id)) {
          throw new AppHttpError("Referenced budget not found.", 404, "NOT_FOUND");
        }
      }
      return queuePendingAction(
        pendingCollector,
        "create_transaction",
        `Create ${args.status} ${args.type}: ${args.merchant_or_title} (${formatMinorCurrency(args.amount_minor, args.currency)})`,
        args
      );
    }

    case "update_transaction": {
      const args = aiToolSchemas.update_transaction.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "update_transaction",
        `Update transaction ${args.merchant_or_title ? `"${args.merchant_or_title}"` : args.transaction_id}`,
        args
      );
    }

    case "delete_transaction": {
      const args = aiToolSchemas.delete_transaction.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "delete_transaction",
        `Delete transaction ${args.transaction_id}`,
        args
      );
    }

    case "create_recurring_transaction": {
      const args = aiToolSchemas.create_recurring_transaction.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "create_recurring_transaction",
        `Create recurring ${args.type} "${args.title}" (${formatMinorCurrency(args.amount_minor, args.currency)})`,
        args
      );
    }

    case "update_recurring_transaction": {
      const args = aiToolSchemas.update_recurring_transaction.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "update_recurring_transaction",
        `Update recurring rule ${args.title ? `"${args.title}"` : args.recurring_id}`,
        args
      );
    }

    case "delete_recurring_transaction": {
      const args = aiToolSchemas.delete_recurring_transaction.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "delete_recurring_transaction",
        `Delete recurring rule ${args.recurring_id}`,
        args
      );
    }

    case "create_product": {
      const args = aiToolSchemas.create_product.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "create_product",
        `Add catalogue product "${args.name}" (${args.default_quantity} ${args.default_unit})`,
        args
      );
    }

    case "update_product": {
      const args = aiToolSchemas.update_product.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "update_product",
        `Update product ${args.name ? `"${args.name}"` : args.product_id}`,
        args
      );
    }

    case "delete_product": {
      const args = aiToolSchemas.delete_product.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "delete_product",
        `Delete product ${args.product_id}`,
        args
      );
    }

    case "record_product_price": {
      const args = aiToolSchemas.record_product_price.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "record_product_price",
        `Record price observation (${args.unit_price_minor} minor per ${args.quantity_basis} ${args.unit})`,
        args
      );
    }

    case "create_shopping_list": {
      const args = aiToolSchemas.create_shopping_list.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "create_shopping_list",
        `Create ${args.list_type.replace("_", " ")} list "${args.title}" with ${args.items.length} item(s)`,
        args
      );
    }

    case "add_shopping_list_items": {
      const args = aiToolSchemas.add_shopping_list_items.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "add_shopping_list_items",
        `Add ${args.items.length} item(s) to shopping list`,
        args
      );
    }

    case "update_shopping_list_item": {
      const args = aiToolSchemas.update_shopping_list_item.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "update_shopping_list_item",
        `Update shopping list item ${args.item_id}`,
        args
      );
    }

    case "delete_shopping_list_item": {
      const args = aiToolSchemas.delete_shopping_list_item.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "delete_shopping_list_item",
        `Remove item from shopping list`,
        args
      );
    }

    case "delete_shopping_list": {
      const args = aiToolSchemas.delete_shopping_list.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "delete_shopping_list",
        `Delete shopping list ${args.list_id}`,
        args
      );
    }

    case "confirm_shopping_list_purchase": {
      const args = aiToolSchemas.confirm_shopping_list_purchase.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "confirm_shopping_list_purchase",
        `Confirm purchase for shopping list (${formatMinorCurrency(args.actual_total_minor, args.currency)})`,
        args
      );
    }

    case "create_food_item": {
      const args = aiToolSchemas.create_food_item.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "create_food_item",
        `Save food "${args.name}" (${args.calories} kcal)`,
        args
      );
    }

    case "update_food_item": {
      const args = aiToolSchemas.update_food_item.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "update_food_item",
        `Update food ${args.name ? `"${args.name}"` : args.food_id}`,
        args
      );
    }

    case "delete_food_item": {
      const args = aiToolSchemas.delete_food_item.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "delete_food_item",
        `Delete food ${args.food_id}`,
        args
      );
    }

    case "create_meal": {
      const args = aiToolSchemas.create_meal.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "create_meal",
        `Plan ${args.meal_slot} meal "${args.title}" on ${args.planned_date_local}`,
        args
      );
    }

    case "update_meal": {
      const args = aiToolSchemas.update_meal.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "update_meal",
        `Update meal ${args.title ? `"${args.title}"` : args.meal_id}`,
        args
      );
    }

    case "delete_meal": {
      const args = aiToolSchemas.delete_meal.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "delete_meal",
        `Delete meal ${args.meal_id}`,
        args
      );
    }

    case "log_meal_entry": {
      const args = aiToolSchemas.log_meal_entry.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "log_meal_entry",
        `Log ${args.meal_slot}: "${args.food_name}" (${args.calories} kcal)`,
        args
      );
    }

    case "update_meal_entry": {
      const args = aiToolSchemas.update_meal_entry.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "update_meal_entry",
        `Update meal log ${args.food_name ? `"${args.food_name}"` : args.entry_id}`,
        args
      );
    }

    case "delete_meal_entry": {
      const args = aiToolSchemas.delete_meal_entry.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "delete_meal_entry",
        `Delete meal entry ${args.entry_id}`,
        args
      );
    }

    case "update_nutrition_goals": {
      const args = aiToolSchemas.update_nutrition_goals.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "update_nutrition_goals",
        `Set daily nutrition targets (${args.daily_calories} kcal, ${args.daily_protein_g}g protein)`,
        args
      );
    }

    case "push_meal_to_shopping_list": {
      const args = aiToolSchemas.push_meal_to_shopping_list.parse(rawInput);
      return queuePendingAction(
        pendingCollector,
        "push_meal_to_shopping_list",
        `Send meal ingredients to shopping list`,
        args
      );
    }
  }
}

export function buildAiToolSet(
  userId: string,
  pendingCollector: PendingConfirmationAction[],
  usedToolNames: string[],
  consentScopes?: AiConsentScopes
) {
  const effectiveConsent: AiConsentScopes = {
    nutrition: consentScopes?.nutrition ?? DEFAULT_CLOSED_CONSENT.nutrition,
    wellness: consentScopes?.wellness ?? DEFAULT_CLOSED_CONSENT.wellness,
    reflections: consentScopes?.reflections ?? DEFAULT_CLOSED_CONSENT.reflections,
    finance: consentScopes?.finance ?? DEFAULT_CLOSED_CONSENT.finance,
  };

  function wrap<T extends z.ZodType>(
    name: AiToolName,
    description: string,
    inputSchema: T
  ) {
    return tool({
      description,
      inputSchema,
      execute: async (args: z.infer<T>) => {
        usedToolNames.push(name);
        return executeValidatedAiTool(
          userId,
          name,
          args,
          pendingCollector,
          effectiveConsent
        );
      },
    });
  }

  return {
    get_workspace_overview: wrap(
      "get_workspace_overview",
      "Read user preferences, timezone, currency, enabled modules, and entity counts across consented features.",
      aiToolSchemas.get_workspace_overview
    ),
    ...(effectiveConsent.finance
      ? {
          get_budget_summary: wrap(
            "get_budget_summary",
            "Read the user's budgets and wallet balances.",
            aiToolSchemas.get_budget_summary
          ),
          get_recent_transactions: wrap(
            "get_recent_transactions",
            "Read recent financial transactions.",
            aiToolSchemas.get_recent_transactions
          ),
          get_recurring_transactions: wrap(
            "get_recurring_transactions",
            "Read recurring bills and recurring income rules.",
            aiToolSchemas.get_recurring_transactions
          ),
        }
      : {}),
    get_shopping_list: wrap(
      "get_shopping_list",
      "Read ration and grocery shopping lists and their items.",
      aiToolSchemas.get_shopping_list
    ),
    suggest_grocery_items: wrap(
      "suggest_grocery_items",
      "Search stored grocery products and latest historical prices.",
      aiToolSchemas.suggest_grocery_items
    ),
    get_tasks: wrap(
      "get_tasks",
      "Read tasks, due dates, time blocks, priorities, and statuses.",
      aiToolSchemas.get_tasks
    ),
    get_routines: wrap(
      "get_routines",
      "Read recurring routines and their steps.",
      aiToolSchemas.get_routines
    ),
    get_reminders: wrap(
      "get_reminders",
      "Read scheduled reminders and categories.",
      aiToolSchemas.get_reminders
    ),
    get_habit_summary: wrap(
      "get_habit_summary",
      "Read tracked habits and recent completion logs.",
      aiToolSchemas.get_habit_summary
    ),
    get_goal_progress: wrap(
      "get_goal_progress",
      "Read personal goals and milestone progress.",
      aiToolSchemas.get_goal_progress
    ),
    ...(effectiveConsent.nutrition
      ? {
          get_nutrition_summary: wrap(
            "get_nutrition_summary",
            "Read daily nutrition targets, saved foods, planned meals, and recent meal logs.",
            aiToolSchemas.get_nutrition_summary
          ),
        }
      : {}),
    get_notification_preferences: wrap(
      "get_notification_preferences",
      "Read quiet hours, daily summary time, and notification channel settings.",
      aiToolSchemas.get_notification_preferences
    ),
    suggest_transaction: wrap(
      "suggest_transaction",
      "Draft a suggested transaction without writing to the database.",
      aiToolSchemas.suggest_transaction
    ),
    suggest_task: wrap(
      "suggest_task",
      "Draft a suggested task without writing to the database.",
      aiToolSchemas.suggest_task
    ),
    update_schedule_preferences: wrap(
      "update_schedule_preferences",
      "Update wake time, sleep time, timezone, currency, monthly budget target, or enabled modules.",
      aiToolSchemas.update_schedule_preferences
    ),
    update_notification_preferences: wrap(
      "update_notification_preferences",
      "Update notification quiet hours, daily summary schedule, or delivery toggles.",
      aiToolSchemas.update_notification_preferences
    ),
    create_routine: wrap(
      "create_routine",
      "Create a recurring daily/weekly routine with optional timed steps.",
      aiToolSchemas.create_routine
    ),
    update_routine: wrap(
      "update_routine",
      "Update or pause/resume an existing routine by ID.",
      aiToolSchemas.update_routine
    ),
    delete_routine: wrap(
      "delete_routine",
      "Delete an existing routine and its steps by ID.",
      aiToolSchemas.delete_routine
    ),
    add_routine_step: wrap(
      "add_routine_step",
      "Add a step to an existing routine.",
      aiToolSchemas.add_routine_step
    ),
    update_routine_step: wrap(
      "update_routine_step",
      "Update or mark today's completion on a routine step.",
      aiToolSchemas.update_routine_step
    ),
    delete_routine_step: wrap(
      "delete_routine_step",
      "Remove a step from a routine.",
      aiToolSchemas.delete_routine_step
    ),
    create_task: wrap(
      "create_task",
      "Create a task or calendar block with optional due date, start/end time, recurrence, checklist, and color tag.",
      aiToolSchemas.create_task
    ),
    update_task: wrap(
      "update_task",
      "Update, reschedule, complete, snooze, or archive an existing task by ID.",
      aiToolSchemas.update_task
    ),
    delete_task: wrap(
      "delete_task",
      "Delete an existing task by ID.",
      aiToolSchemas.delete_task
    ),
    create_reminder: wrap(
      "create_reminder",
      "Schedule a one-time or recurring reminder (automatically queues notifications).",
      aiToolSchemas.create_reminder
    ),
    update_reminder: wrap(
      "update_reminder",
      "Update, snooze, complete, or dismiss an existing reminder by ID.",
      aiToolSchemas.update_reminder
    ),
    delete_reminder: wrap(
      "delete_reminder",
      "Delete an existing reminder and cancel its pending notification jobs.",
      aiToolSchemas.delete_reminder
    ),
    create_habit: wrap(
      "create_habit",
      "Create a boolean, numeric, or duration habit.",
      aiToolSchemas.create_habit
    ),
    update_habit: wrap(
      "update_habit",
      "Update or archive an existing habit by ID.",
      aiToolSchemas.update_habit
    ),
    delete_habit: wrap(
      "delete_habit",
      "Delete a habit by ID.",
      aiToolSchemas.delete_habit
    ),
    log_habit: wrap(
      "log_habit",
      "Log completion or numeric/duration progress for a habit on a YYYY-MM-DD date.",
      aiToolSchemas.log_habit
    ),
    create_goal: wrap(
      "create_goal",
      "Create a personal goal with optional target value, deadline, and milestones.",
      aiToolSchemas.create_goal
    ),
    update_goal: wrap(
      "update_goal",
      "Update a goal's current progress, target, deadline, or status.",
      aiToolSchemas.update_goal
    ),
    delete_goal: wrap(
      "delete_goal",
      "Delete a goal and its milestones by ID.",
      aiToolSchemas.delete_goal
    ),
    add_goal_milestone: wrap(
      "add_goal_milestone",
      "Add a milestone to an existing goal.",
      aiToolSchemas.add_goal_milestone
    ),
    toggle_goal_milestone: wrap(
      "toggle_goal_milestone",
      "Mark a goal milestone completed or incomplete.",
      aiToolSchemas.toggle_goal_milestone
    ),
    create_wallet: wrap(
      "create_wallet",
      "Create a bank, UPI, cash, card, or savings wallet.",
      aiToolSchemas.create_wallet
    ),
    create_budget: wrap(
      "create_budget",
      "Create a monthly or custom budget with optional category allocations.",
      aiToolSchemas.create_budget
    ),
    update_budget: wrap(
      "update_budget",
      "Update an existing budget's name, limit, dates, or alert threshold.",
      aiToolSchemas.update_budget
    ),
    delete_budget: wrap(
      "delete_budget",
      "Delete a budget by ID.",
      aiToolSchemas.delete_budget
    ),
    create_transaction: wrap(
      "create_transaction",
      "Create an actual, planned, or reserved expense/income/transfer (amounts in integer minor units, e.g. 50000 for 500.00).",
      aiToolSchemas.create_transaction
    ),
    update_transaction: wrap(
      "update_transaction",
      "Update an existing transaction by ID.",
      aiToolSchemas.update_transaction
    ),
    delete_transaction: wrap(
      "delete_transaction",
      "Delete an existing transaction by ID.",
      aiToolSchemas.delete_transaction
    ),
    create_recurring_transaction: wrap(
      "create_recurring_transaction",
      "Create a recurring bill or recurring income rule with RRULE recurrence.",
      aiToolSchemas.create_recurring_transaction
    ),
    update_recurring_transaction: wrap(
      "update_recurring_transaction",
      "Update or pause/resume an existing recurring bill or income rule.",
      aiToolSchemas.update_recurring_transaction
    ),
    delete_recurring_transaction: wrap(
      "delete_recurring_transaction",
      "Delete a recurring transaction rule by ID.",
      aiToolSchemas.delete_recurring_transaction
    ),
    create_product: wrap(
      "create_product",
      "Add a grocery/ration staple product to the user's catalogue with optional initial price.",
      aiToolSchemas.create_product
    ),
    update_product: wrap(
      "update_product",
      "Update a catalogue product by ID.",
      aiToolSchemas.update_product
    ),
    delete_product: wrap(
      "delete_product",
      "Delete a catalogue product by ID.",
      aiToolSchemas.delete_product
    ),
    record_product_price: wrap(
      "record_product_price",
      "Record a historical price observation for a catalogue product.",
      aiToolSchemas.record_product_price
    ),
    create_shopping_list: wrap(
      "create_shopping_list",
      "Create a monthly ration, weekly grocery, or custom shopping list with items.",
      aiToolSchemas.create_shopping_list
    ),
    add_shopping_list_items: wrap(
      "add_shopping_list_items",
      "Add one or more grocery items to an existing shopping list.",
      aiToolSchemas.add_shopping_list_items
    ),
    update_shopping_list_item: wrap(
      "update_shopping_list_item",
      "Update status, quantity, or estimated price of a shopping list item.",
      aiToolSchemas.update_shopping_list_item
    ),
    delete_shopping_list_item: wrap(
      "delete_shopping_list_item",
      "Remove an item from a shopping list.",
      aiToolSchemas.delete_shopping_list_item
    ),
    delete_shopping_list: wrap(
      "delete_shopping_list",
      "Delete a shopping list by ID.",
      aiToolSchemas.delete_shopping_list
    ),
    confirm_shopping_list_purchase: wrap(
      "confirm_shopping_list_purchase",
      "Confirm purchase of a shopping list for an actual total amount (creates linked finance expense).",
      aiToolSchemas.confirm_shopping_list_purchase
    ),
    create_food_item: wrap(
      "create_food_item",
      "Save a reusable food item with calories and macros in the food catalogue.",
      aiToolSchemas.create_food_item
    ),
    update_food_item: wrap(
      "update_food_item",
      "Update a saved food item by ID.",
      aiToolSchemas.update_food_item
    ),
    delete_food_item: wrap(
      "delete_food_item",
      "Delete a saved food item by ID.",
      aiToolSchemas.delete_food_item
    ),
    create_meal: wrap(
      "create_meal",
      "Plan a meal for breakfast/lunch/dinner/snack on YYYY-MM-DD with ingredients (optionally push to shopping list).",
      aiToolSchemas.create_meal
    ),
    update_meal: wrap(
      "update_meal",
      "Update a planned meal by ID.",
      aiToolSchemas.update_meal
    ),
    delete_meal: wrap(
      "delete_meal",
      "Delete a planned meal by ID.",
      aiToolSchemas.delete_meal
    ),
    log_meal_entry: wrap(
      "log_meal_entry",
      "Log a consumed food/meal entry with calories and macros.",
      aiToolSchemas.log_meal_entry
    ),
    update_meal_entry: wrap(
      "update_meal_entry",
      "Update a logged meal entry by ID.",
      aiToolSchemas.update_meal_entry
    ),
    delete_meal_entry: wrap(
      "delete_meal_entry",
      "Delete a logged meal entry by ID.",
      aiToolSchemas.delete_meal_entry
    ),
    update_nutrition_goals: wrap(
      "update_nutrition_goals",
      "Update daily calorie, protein, carb, and fat targets.",
      aiToolSchemas.update_nutrition_goals
    ),
    push_meal_to_shopping_list: wrap(
      "push_meal_to_shopping_list",
      "Send a planned meal's ingredients to a shopping list without modifying actual finances.",
      aiToolSchemas.push_meal_to_shopping_list
    ),
  };
}
