import { describe, expect, it } from "vitest";
import { entityIdSchema, isValidEntityId } from "@/lib/validation/ids";
import {
  createRecurringSchema,
  createTransactionSchema,
  updateTransactionSchema,
} from "@/modules/finance/schema";
import { toggleMilestoneSchema } from "@/modules/goals/schema";
import {
  createMealEntrySchema,
  mealToShoppingListSchema,
} from "@/modules/nutrition/schema";
import {
  addShoppingItemSchema,
  confirmPurchaseSchema,
  createShoppingListSchema,
  updateShoppingItemSchema,
} from "@/modules/ration/schema";
import {
  createReminderSchema,
  updateRoutineItemSchema,
} from "@/modules/routine/schema";
import { aiToolSchemas } from "@/modules/ai/tools";

const FIRESTORE_AUTO_ID = "aB3dE5fG7hJ9kL1mN3pQ"; // 20-char Firestore colRef.doc() ID
const FIRESTORE_AUTO_ID_2 = "zY9xW7vU5tS3rQ1pO9nM";
const LEGACY_UUID = "11111111-1111-4111-8111-111111111111";

describe("entityIdSchema & cross-module Firestore Auto-ID compatibility", () => {
  it("accepts both 20-char Firestore Auto-IDs and legacy UUIDs while rejecting unsafe strings", () => {
    expect(entityIdSchema.safeParse(FIRESTORE_AUTO_ID).success).toBe(true);
    expect(entityIdSchema.safeParse(LEGACY_UUID).success).toBe(true);
    expect(isValidEntityId(FIRESTORE_AUTO_ID)).toBe(true);
    expect(isValidEntityId(LEGACY_UUID)).toBe(true);

    expect(entityIdSchema.safeParse("").success).toBe(false);
    expect(entityIdSchema.safeParse("abc").success).toBe(false);
    expect(entityIdSchema.safeParse("../secret/doc").success).toBe(false);
    expect(entityIdSchema.safeParse("foo/bar/baz").success).toBe(false);
    expect(entityIdSchema.safeParse("a".repeat(129)).success).toBe(false);
  });

  it("validates Finance, Goals, Nutrition, Ration, Routine & AI schemas with Firestore Auto-IDs", () => {
    expect(
      createTransactionSchema.safeParse({
        wallet_id: FIRESTORE_AUTO_ID,
        destination_wallet_id: FIRESTORE_AUTO_ID_2,
        budget_id: FIRESTORE_AUTO_ID,
        category_id: FIRESTORE_AUTO_ID,
        source_id: FIRESTORE_AUTO_ID,
        type: "transfer",
        amount_minor: 50000,
        merchant_or_title: "Move to savings",
      }).success
    ).toBe(true);

    expect(
      updateTransactionSchema.safeParse({
        wallet_id: FIRESTORE_AUTO_ID,
        budget_id: FIRESTORE_AUTO_ID_2,
      }).success
    ).toBe(true);

    expect(
      createRecurringSchema.safeParse({
        wallet_id: FIRESTORE_AUTO_ID,
        budget_id: FIRESTORE_AUTO_ID_2,
        type: "expense",
        amount_minor: 100000,
        title: "Rent",
        rrule_text: "FREQ=MONTHLY;INTERVAL=1",
        next_run_at: "2027-02-01T09:00:00.000Z",
      }).success
    ).toBe(true);

    expect(
      toggleMilestoneSchema.safeParse({
        milestoneId: FIRESTORE_AUTO_ID,
        is_completed: true,
      }).success
    ).toBe(true);

    expect(
      createMealEntrySchema.safeParse({
        food_item_id: FIRESTORE_AUTO_ID,
        meal_id: FIRESTORE_AUTO_ID_2,
        food_name: "Oats",
        calories: 300,
        protein_g: 10,
        carbs_g: 50,
        fat_g: 5,
      }).success
    ).toBe(true);

    expect(
      mealToShoppingListSchema.safeParse({
        meal_id: FIRESTORE_AUTO_ID,
        shopping_list_id: FIRESTORE_AUTO_ID_2,
      }).success
    ).toBe(true);

    expect(
      createShoppingListSchema.safeParse({
        title: "Weekly Ration",
        target_budget_id: FIRESTORE_AUTO_ID,
        target_wallet_id: FIRESTORE_AUTO_ID_2,
        clone_from_list_id: FIRESTORE_AUTO_ID,
      }).success
    ).toBe(true);

    expect(
      addShoppingItemSchema.safeParse({
        product_id: FIRESTORE_AUTO_ID,
        item_name: "Rice",
      }).success
    ).toBe(true);

    expect(
      updateShoppingItemSchema.safeParse({
        itemId: FIRESTORE_AUTO_ID,
        status: "in_cart",
      }).success
    ).toBe(true);

    expect(
      confirmPurchaseSchema.safeParse({
        actual_total_minor: 150000,
        wallet_id: FIRESTORE_AUTO_ID,
        budget_id: FIRESTORE_AUTO_ID_2,
        payment_method: "card",
        item_actuals: [
          {
            item_id: FIRESTORE_AUTO_ID,
            actual_unit_price_minor: 150000,
            purchased: true,
          },
        ],
      }).success
    ).toBe(true);

    expect(
      updateRoutineItemSchema.safeParse({
        itemId: FIRESTORE_AUTO_ID,
        title: "Stretch",
      }).success
    ).toBe(true);

    expect(
      createReminderSchema.safeParse({
        title: "Bill due",
        remind_at: "2027-01-10T09:00:00.000Z",
        related_entity_id: FIRESTORE_AUTO_ID,
      }).success
    ).toBe(true);

    expect(
      aiToolSchemas.get_budget_summary.safeParse({ budget_id: FIRESTORE_AUTO_ID })
        .success
    ).toBe(true);
    expect(
      aiToolSchemas.get_shopping_list.safeParse({ list_id: FIRESTORE_AUTO_ID })
        .success
    ).toBe(true);
    expect(
      aiToolSchemas.create_reminder.safeParse({
        title: "Check bill",
        remind_at: "2027-01-10T09:00:00.000Z",
        related_entity_id: FIRESTORE_AUTO_ID,
      }).success
    ).toBe(true);
    expect(
      aiToolSchemas.create_transaction.safeParse({
        merchant_or_title: "Move to savings",
        amount_minor: 50000,
        type: "transfer",
        wallet_id: FIRESTORE_AUTO_ID,
        destination_wallet_id: FIRESTORE_AUTO_ID_2,
      }).success
    ).toBe(true);
  });
});
