// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { resetHarnessState } from "@/services/database/harness";
import { listTransactions } from "@/modules/finance/service";
import {
  createMeal,
  createMealEntry,
  pushMealIngredientsToShoppingList,
  summarizeDailyNutrition,
} from "@/modules/nutrition/service";
import { getShoppingListDetail } from "@/modules/ration/service";
import {
  computeHabitStreaks,
  createHabit,
  logHabitProgress,
} from "@/modules/habits/service";
import {
  addGoalMilestone,
  createGoal,
  listGoalsWithMilestones,
  toggleGoalMilestone,
  updateGoalProgress,
} from "@/modules/goals/service";

describe("Stage 7 Lifestyle modules (Nutrition, Habits, Goals)", () => {
  const userId = "55555555-5555-4555-8555-555555555555";

  beforeEach(() => {
    resetHarnessState();
  });

  it("summarizes daily macros and pushes meal ingredients to grocery lists without creating expenses", async () => {
    await createMealEntry(userId, {
      food_name: "Dal & Rice",
      meal_slot: "lunch",
      servings: 1.5,
      calories: 400,
      protein_g: 16,
      carbs_g: 60,
      fat_g: 8,
      is_estimated: true,
      logged_at: "2026-12-26T07:00:00.000Z", // 12:30 IST on 2026-12-26
    });

    const summary = summarizeDailyNutrition(
      [
        {
          id: "e1",
          user_id: userId,
          food_item_id: null,
          meal_id: null,
          food_name: "Dal & Rice",
          meal_slot: "lunch",
          servings: 1.5,
          calories: 400,
          protein_g: 16,
          carbs_g: 60,
          fat_g: 8,
          is_estimated: true,
          logged_at: "2026-12-26T07:00:00.000Z",
          idempotency_key: null,
          created_at: "2026-12-26T07:00:00.000Z",
          updated_at: "2026-12-26T07:00:00.000Z",
        },
      ],
      "Asia/Kolkata",
      "2026-12-26"
    );
    expect(summary.calories).toBe(600);
    expect(summary.protein_g).toBe(24);
    expect(summary.hasEstimated).toBe(true);

    const meal = await createMeal(userId, {
      title: "Poha Breakfast",
      meal_slot: "breakfast",
      planned_date_local: "2026-12-26",
      notes: "",
      ingredients_json: [
        { name: "Flattened Rice (Poha)", quantity: 500, unit: "g" },
        { name: "Peanuts", quantity: 200, unit: "g" },
      ],
    });

    const pushed = await pushMealIngredientsToShoppingList(userId, {
      meal_id: meal.id,
    });
    expect(pushed.addedCount).toBe(2);

    const listDetail = await getShoppingListDetail(userId, pushed.shoppingListId);
    expect(listDetail?.items).toHaveLength(2);
    // CRITICAL: Pushing meal ingredients NEVER touches actual finances!
    expect(await listTransactions(userId)).toHaveLength(0);
  });

  it("calculates habit streaks across boolean and numeric targets", async () => {
    const habit = await createHabit(userId, {
      title: "Hydration",
      description: "",
      tracking_type: "numeric",
      target_value: 8,
      unit_label: "glasses",
      rrule_text: "FREQ=DAILY;INTERVAL=1",
      timezone: "Asia/Kolkata",
    });

    const l1 = await logHabitProgress(userId, habit.id, {
      log_date_local: "2026-12-24",
      completed: false,
      numeric_value: 8,
      duration_minutes: 0,
      notes: "",
    });
    const l2 = await logHabitProgress(userId, habit.id, {
      log_date_local: "2026-12-25",
      completed: false,
      numeric_value: 9,
      duration_minutes: 0,
      notes: "",
    });
    // Only 5/8 on Dec 26 -> should NOT count as completed!
    const l3 = await logHabitProgress(userId, habit.id, {
      log_date_local: "2026-12-26",
      completed: true,
      numeric_value: 5,
      duration_minutes: 0,
      notes: "",
    });

    expect(l1.completed).toBe(true);
    expect(l2.completed).toBe(true);
    expect(l3.completed).toBe(false);

    const streaks = computeHabitStreaks([l1, l2, l3], "2026-12-26");
    expect(streaks.currentStreak).toBe(2);
    expect(streaks.bestStreak).toBe(2);
    expect(streaks.totalCompletions).toBe(2);
  });

  it("tracks goal progress, milestones, and auto-completion", async () => {
    const goal = await createGoal(userId, {
      title: "Save Emergency Fund",
      description: "",
      category: "financial",
      target_value: 50000,
      current_value: 10000,
      unit_label: "INR",
    });
    const ms = await addGoalMilestone(userId, goal.id, {
      title: "First 25,000 INR",
      target_value: 25000,
      sort_order: 0,
    });
    await toggleGoalMilestone(userId, goal.id, ms.id, true);

    const completedGoal = await updateGoalProgress(userId, goal.id, {
      current_value: 50000,
    });
    expect(completedGoal.status).toBe("completed");

    const { milestonesByGoal } = await listGoalsWithMilestones(userId);
    expect(milestonesByGoal[goal.id]?.[0]?.is_completed).toBe(true);
  });
});
