import crypto from "node:crypto";
import { getLocalDateKey, localDateTimeToUtcIso } from "@/lib/date";
import { isFirebaseConfigured, isLocalHarnessAllowed } from "@/lib/env";
import { getAdminDb } from "@/lib/firebase/admin";
import {
  runIdempotentCreate,
  userCollection,
  userMetaDoc,
} from "@/lib/firebase/firestore";
import { AppHttpError, sanitizePlainText } from "@/lib/security/sanitize";
import {
  addShoppingListItem,
  createShoppingList,
  getShoppingListDetail,
} from "@/modules/ration/service";
import {
  getHarnessCollection,
  mutateHarnessCollection,
} from "@/services/database/harness";
import type {
  FoodItemRow,
  MealEntryRow,
  MealIngredient,
  MealRow,
  MealSlot,
  NutritionGoalsRow,
} from "./types";

export function defaultNutritionGoals(userId: string): NutritionGoalsRow {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    user_id: userId,
    daily_calories: 2000,
    daily_protein_g: 75,
    daily_carbs_g: 250,
    daily_fat_g: 65,
    is_active: true,
    created_at: now,
    updated_at: now,
  };
}

export function summarizeDailyNutrition(
  entries: readonly MealEntryRow[],
  timezone: string,
  targetLocalDate: string
): {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  entryCount: number;
  hasEstimated: boolean;
} {
  const dayEntries = entries.filter(
    (e) => getLocalDateKey(e.logged_at, timezone) === targetLocalDate
  );

  let calories = 0;
  let protein_g = 0;
  let carbs_g = 0;
  let fat_g = 0;
  let hasEstimated = false;

  for (const e of dayEntries) {
    calories += Math.round(e.calories * e.servings * 10) / 10;
    protein_g += Math.round(e.protein_g * e.servings * 10) / 10;
    carbs_g += Math.round(e.carbs_g * e.servings * 10) / 10;
    fat_g += Math.round(e.fat_g * e.servings * 10) / 10;
    if (e.is_estimated) hasEstimated = true;
  }

  return {
    calories: Math.round(calories),
    protein_g: Math.round(protein_g * 10) / 10,
    carbs_g: Math.round(carbs_g * 10) / 10,
    fat_g: Math.round(fat_g * 10) / 10,
    entryCount: dayEntries.length,
    hasEstimated,
  };
}

export async function listFoodItems(userId: string): Promise<FoodItemRow[]> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return [];
    const snap = await userCollection(db, userId, "food_items")
      .orderBy("name", "asc")
      .get();
    return snap.docs.map((d) => d.data() as FoodItemRow);
  }
  if (!isLocalHarnessAllowed()) return [];
  return getHarnessCollection<FoodItemRow>("food_items", userId).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
}

export async function createFoodItem(
  userId: string,
  input: {
    name: string;
    serving_size: number;
    serving_unit: string;
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    is_estimated: boolean;
    source_note: string;
  },
  idempotencyKey?: string | null
): Promise<FoodItemRow> {
  const now = new Date().toISOString();
  const cleanName = sanitizePlainText(input.name, 120);
  const cleanNote = sanitizePlainText(input.source_note, 240);

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const { row } = await runIdempotentCreate<FoodItemRow>(db, {
      userId,
      collectionName: "food_items",
      idempotencyKey,
      buildRow: (docId) => ({
        id: docId,
        user_id: userId,
        ...input,
        name: cleanName,
        source_note: cleanNote,
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      }),
    });
    return row;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  return mutateHarnessCollection<FoodItemRow>(
    "food_items",
    userId,
    (rows, userRows) => {
      if (idempotencyKey) {
        const dup = userRows.find((r) => r.idempotency_key === idempotencyKey);
        if (dup) return { nextRows: rows, result: dup };
      }
      const row: FoodItemRow = {
        id: crypto.randomUUID(),
        user_id: userId,
        ...input,
        name: cleanName,
        source_note: cleanNote,
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      };
      return { nextRows: [...rows, row], result: row };
    }
  ) as FoodItemRow;
}

export async function getFoodItemById(
  userId: string,
  foodId: string
): Promise<FoodItemRow | null> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return null;
    const snap = await userCollection(db, userId, "food_items").doc(foodId).get();
    return snap.exists ? (snap.data() as FoodItemRow) : null;
  }
  if (!isLocalHarnessAllowed()) return null;
  return (
    getHarnessCollection<FoodItemRow>("food_items", userId).find(
      (f) => f.id === foodId
    ) ?? null
  );
}

export async function updateFoodItem(
  userId: string,
  foodId: string,
  patch: Partial<{
    name: string;
    serving_size: number;
    serving_unit: string;
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    is_estimated: boolean;
    source_note: string;
  }>
): Promise<FoodItemRow> {
  const now = new Date().toISOString();
  const cleanPatch: Partial<FoodItemRow> = {
    ...patch,
    ...(patch.name !== undefined ? { name: sanitizePlainText(patch.name, 120) } : {}),
    ...(patch.source_note !== undefined
      ? { source_note: sanitizePlainText(patch.source_note, 240) }
      : {}),
  };

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const ref = userCollection(db, userId, "food_items").doc(foodId);
    const snap = await ref.get();
    if (!snap.exists) throw new AppHttpError("Food item not found", 404, "NOT_FOUND");
    const next: FoodItemRow = {
      ...(snap.data() as FoodItemRow),
      ...cleanPatch,
      updated_at: now,
    };
    await ref.set(next);
    return next;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const updated = mutateHarnessCollection<FoodItemRow>(
    "food_items",
    userId,
    (rows) => {
      let found: FoodItemRow | null = null;
      const nextRows = rows.map((f) => {
        if (f.id === foodId && f.user_id === userId) {
          found = { ...f, ...cleanPatch, updated_at: now };
          return found;
        }
        return f;
      });
      return { nextRows, result: found };
    }
  ) as FoodItemRow | null;
  if (!updated) throw new AppHttpError("Food item not found", 404, "NOT_FOUND");
  return updated;
}

export async function deleteFoodItem(
  userId: string,
  foodId: string
): Promise<void> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const ref = userCollection(db, userId, "food_items").doc(foodId);
    const snap = await ref.get();
    if (!snap.exists) throw new AppHttpError("Food item not found", 404, "NOT_FOUND");
    await ref.delete();
    return;
  }
  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const removed = mutateHarnessCollection<FoodItemRow>(
    "food_items",
    userId,
    (rows) => {
      const exists = rows.some((f) => f.id === foodId && f.user_id === userId);
      if (!exists) return { nextRows: rows, result: false };
      return {
        nextRows: rows.filter((f) => !(f.id === foodId && f.user_id === userId)),
        result: true,
      };
    }
  ) as boolean;
  if (!removed) throw new AppHttpError("Food item not found", 404, "NOT_FOUND");
}

export async function listMeals(userId: string): Promise<MealRow[]> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return [];
    const snap = await userCollection(db, userId, "meals")
      .orderBy("planned_date_local", "desc")
      .get();
    return snap.docs.map((d) => d.data() as MealRow);
  }
  if (!isLocalHarnessAllowed()) return [];
  return getHarnessCollection<MealRow>("meals", userId).sort((a, b) =>
    b.planned_date_local.localeCompare(a.planned_date_local)
  );
}

export async function createMeal(
  userId: string,
  input: {
    title: string;
    meal_slot: MealSlot;
    planned_date_local: string;
    notes: string;
    ingredients_json: MealIngredient[];
  },
  idempotencyKey?: string | null
): Promise<MealRow> {
  const now = new Date().toISOString();
  const cleanTitle = sanitizePlainText(input.title, 140);
  const cleanNotes = sanitizePlainText(input.notes, 1000);

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const { row } = await runIdempotentCreate<MealRow>(db, {
      userId,
      collectionName: "meals",
      idempotencyKey,
      buildRow: (docId) => ({
        id: docId,
        user_id: userId,
        title: cleanTitle,
        meal_slot: input.meal_slot,
        planned_date_local: input.planned_date_local,
        notes: cleanNotes,
        ingredients_json: input.ingredients_json,
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      }),
    });
    return row;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  return mutateHarnessCollection<MealRow>("meals", userId, (rows, userRows) => {
    if (idempotencyKey) {
      const dup = userRows.find((r) => r.idempotency_key === idempotencyKey);
      if (dup) return { nextRows: rows, result: dup };
    }
    const row: MealRow = {
      id: crypto.randomUUID(),
      user_id: userId,
      title: cleanTitle,
      meal_slot: input.meal_slot,
      planned_date_local: input.planned_date_local,
      notes: cleanNotes,
      ingredients_json: input.ingredients_json,
      idempotency_key: idempotencyKey ?? null,
      created_at: now,
      updated_at: now,
    };
    return { nextRows: [...rows, row], result: row };
  }) as MealRow;
}

export async function getMealById(
  userId: string,
  mealId: string
): Promise<MealRow | null> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return null;
    const snap = await userCollection(db, userId, "meals").doc(mealId).get();
    return snap.exists ? (snap.data() as MealRow) : null;
  }
  if (!isLocalHarnessAllowed()) return null;
  return (
    getHarnessCollection<MealRow>("meals", userId).find((m) => m.id === mealId) ??
    null
  );
}

export async function updateMeal(
  userId: string,
  mealId: string,
  patch: Partial<{
    title: string;
    meal_slot: MealSlot;
    planned_date_local: string;
    notes: string;
    ingredients_json: MealIngredient[];
  }>
): Promise<MealRow> {
  const now = new Date().toISOString();
  const cleanPatch: Partial<MealRow> = {
    ...patch,
    ...(patch.title !== undefined ? { title: sanitizePlainText(patch.title, 140) } : {}),
    ...(patch.notes !== undefined
      ? { notes: sanitizePlainText(patch.notes, 1000) }
      : {}),
  };

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const ref = userCollection(db, userId, "meals").doc(mealId);
    const snap = await ref.get();
    if (!snap.exists) throw new AppHttpError("Meal not found", 404, "NOT_FOUND");
    const next: MealRow = {
      ...(snap.data() as MealRow),
      ...cleanPatch,
      updated_at: now,
    };
    await ref.set(next);
    return next;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const updated = mutateHarnessCollection<MealRow>("meals", userId, (rows) => {
    let found: MealRow | null = null;
    const nextRows = rows.map((m) => {
      if (m.id === mealId && m.user_id === userId) {
        found = { ...m, ...cleanPatch, updated_at: now };
        return found;
      }
      return m;
    });
    return { nextRows, result: found };
  }) as MealRow | null;
  if (!updated) throw new AppHttpError("Meal not found", 404, "NOT_FOUND");
  return updated;
}

export async function deleteMeal(userId: string, mealId: string): Promise<void> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const ref = userCollection(db, userId, "meals").doc(mealId);
    const snap = await ref.get();
    if (!snap.exists) throw new AppHttpError("Meal not found", 404, "NOT_FOUND");
    await ref.delete();
    return;
  }
  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const removed = mutateHarnessCollection<MealRow>("meals", userId, (rows) => {
    const exists = rows.some((m) => m.id === mealId && m.user_id === userId);
    if (!exists) return { nextRows: rows, result: false };
    return {
      nextRows: rows.filter((m) => !(m.id === mealId && m.user_id === userId)),
      result: true,
    };
  }) as boolean;
  if (!removed) throw new AppHttpError("Meal not found", 404, "NOT_FOUND");
}

export async function listMealEntries(userId: string): Promise<MealEntryRow[]> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return [];
    const snap = await userCollection(db, userId, "meal_entries")
      .orderBy("logged_at", "desc")
      .limit(100)
      .get();
    return snap.docs.map((d) => d.data() as MealEntryRow);
  }
  if (!isLocalHarnessAllowed()) return [];
  return getHarnessCollection<MealEntryRow>("meal_entries", userId).sort(
    (a, b) => b.logged_at.localeCompare(a.logged_at)
  );
}

/**
 * Date-bounded meal entry query avoiding silent `.limit(100)` truncation on
 * historical nutrition reports and daily wellness snapshots.
 */
export async function getMealEntriesForDateRange(
  userId: string,
  startDateLocal: string,
  endDateLocal: string,
  timezone: string
): Promise<MealEntryRow[]> {
  const startUtc = localDateTimeToUtcIso(startDateLocal, "00:00", timezone);
  const endUtc = localDateTimeToUtcIso(endDateLocal, "23:59", timezone);
  const endIso = new Date(new Date(endUtc).getTime() + 59_999).toISOString();

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return [];
    const snap = await userCollection(db, userId, "meal_entries")
      .where("logged_at", ">=", startUtc)
      .where("logged_at", "<=", endIso)
      .orderBy("logged_at", "desc")
      .get();
    return snap.docs.map((d) => d.data() as MealEntryRow);
  }
  if (!isLocalHarnessAllowed()) return [];
  return getHarnessCollection<MealEntryRow>("meal_entries", userId)
    .filter((e) => e.logged_at >= startUtc && e.logged_at <= endIso)
    .sort((a, b) => b.logged_at.localeCompare(a.logged_at));
}

export async function createMealEntry(
  userId: string,
  input: {
    food_item_id?: string | null;
    meal_id?: string | null;
    food_name: string;
    meal_slot: MealSlot;
    servings: number;
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    is_estimated: boolean;
    logged_at?: string;
  },
  idempotencyKey?: string | null
): Promise<MealEntryRow> {
  const now = new Date().toISOString();
  const cleanName = sanitizePlainText(input.food_name, 140);

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const { row } = await runIdempotentCreate<MealEntryRow>(db, {
      userId,
      collectionName: "meal_entries",
      idempotencyKey,
      buildRow: (docId) => ({
        id: docId,
        user_id: userId,
        food_item_id: input.food_item_id ?? null,
        meal_id: input.meal_id ?? null,
        food_name: cleanName,
        meal_slot: input.meal_slot,
        servings: input.servings,
        calories: input.calories,
        protein_g: input.protein_g,
        carbs_g: input.carbs_g,
        fat_g: input.fat_g,
        is_estimated: input.is_estimated,
        logged_at: input.logged_at ?? now,
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      }),
    });
    return row;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  return mutateHarnessCollection<MealEntryRow>(
    "meal_entries",
    userId,
    (rows, userRows) => {
      if (idempotencyKey) {
        const dup = userRows.find((r) => r.idempotency_key === idempotencyKey);
        if (dup) return { nextRows: rows, result: dup };
      }
      const row: MealEntryRow = {
        id: crypto.randomUUID(),
        user_id: userId,
        food_item_id: input.food_item_id ?? null,
        meal_id: input.meal_id ?? null,
        food_name: cleanName,
        meal_slot: input.meal_slot,
        servings: input.servings,
        calories: input.calories,
        protein_g: input.protein_g,
        carbs_g: input.carbs_g,
        fat_g: input.fat_g,
        is_estimated: input.is_estimated,
        logged_at: input.logged_at ?? now,
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      };
      return { nextRows: [...rows, row], result: row };
    }
  ) as MealEntryRow;
}

export async function getMealEntryById(
  userId: string,
  entryId: string
): Promise<MealEntryRow | null> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return null;
    const snap = await userCollection(db, userId, "meal_entries")
      .doc(entryId)
      .get();
    return snap.exists ? (snap.data() as MealEntryRow) : null;
  }
  if (!isLocalHarnessAllowed()) return null;
  return (
    getHarnessCollection<MealEntryRow>("meal_entries", userId).find(
      (e) => e.id === entryId
    ) ?? null
  );
}

export async function updateMealEntry(
  userId: string,
  entryId: string,
  patch: Partial<{
    food_name: string;
    meal_slot: MealSlot;
    servings: number;
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    is_estimated: boolean;
    logged_at: string;
  }>
): Promise<MealEntryRow> {
  const now = new Date().toISOString();
  const cleanPatch: Partial<MealEntryRow> = {
    ...patch,
    ...(patch.food_name !== undefined
      ? { food_name: sanitizePlainText(patch.food_name, 140) }
      : {}),
  };

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const ref = userCollection(db, userId, "meal_entries").doc(entryId);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new AppHttpError("Meal entry not found", 404, "NOT_FOUND");
    }
    const next: MealEntryRow = {
      ...(snap.data() as MealEntryRow),
      ...cleanPatch,
      updated_at: now,
    };
    await ref.set(next);
    return next;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const updated = mutateHarnessCollection<MealEntryRow>(
    "meal_entries",
    userId,
    (rows) => {
      let found: MealEntryRow | null = null;
      const nextRows = rows.map((e) => {
        if (e.id === entryId && e.user_id === userId) {
          found = { ...e, ...cleanPatch, updated_at: now };
          return found;
        }
        return e;
      });
      return { nextRows, result: found };
    }
  ) as MealEntryRow | null;
  if (!updated) throw new AppHttpError("Meal entry not found", 404, "NOT_FOUND");
  return updated;
}

export async function deleteMealEntry(
  userId: string,
  entryId: string
): Promise<void> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const ref = userCollection(db, userId, "meal_entries").doc(entryId);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new AppHttpError("Meal entry not found", 404, "NOT_FOUND");
    }
    await ref.delete();
    return;
  }
  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const removed = mutateHarnessCollection<MealEntryRow>(
    "meal_entries",
    userId,
    (rows) => {
      const exists = rows.some((e) => e.id === entryId && e.user_id === userId);
      if (!exists) return { nextRows: rows, result: false };
      return {
        nextRows: rows.filter((e) => !(e.id === entryId && e.user_id === userId)),
        result: true,
      };
    }
  ) as boolean;
  if (!removed) throw new AppHttpError("Meal entry not found", 404, "NOT_FOUND");
}

export async function getNutritionGoals(
  userId: string
): Promise<NutritionGoalsRow> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return defaultNutritionGoals(userId);
    const snap = await userMetaDoc(db, userId, "nutrition_goals").get();
    return snap.exists
      ? (snap.data() as NutritionGoalsRow)
      : defaultNutritionGoals(userId);
  }
  if (!isLocalHarnessAllowed()) return defaultNutritionGoals(userId);
  return (
    getHarnessCollection<NutritionGoalsRow>("nutrition_goals", userId)[0] ??
    defaultNutritionGoals(userId)
  );
}

export async function saveNutritionGoals(
  userId: string,
  input: {
    daily_calories: number;
    daily_protein_g: number;
    daily_carbs_g: number;
    daily_fat_g: number;
  }
): Promise<NutritionGoalsRow> {
  const now = new Date().toISOString();
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const ref = userMetaDoc(db, userId, "nutrition_goals");
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const existing = snap.exists ? (snap.data() as NutritionGoalsRow) : null;
      const next: NutritionGoalsRow = {
        id: existing?.id ?? crypto.randomUUID(),
        user_id: userId,
        ...input,
        is_active: true,
        created_at: existing?.created_at ?? now,
        updated_at: now,
      };
      tx.set(ref, next);
      return next;
    });
  }
  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  return mutateHarnessCollection<NutritionGoalsRow>(
    "nutrition_goals",
    userId,
    (rows, userRows) => {
      const existing = userRows[0];
      const next: NutritionGoalsRow = {
        id: existing?.id ?? crypto.randomUUID(),
        user_id: userId,
        ...input,
        is_active: true,
        created_at: existing?.created_at ?? now,
        updated_at: now,
      };
      return {
        nextRows: [...rows.filter((r) => r.user_id !== userId), next],
        result: next,
      };
    }
  ) as NutritionGoalsRow;
}

/**
 * Adds a planned meal's ingredients to a Ration shopping list without touching
 * any financial actual balances (planned grocery items stay separate until purchase confirmation).
 */
export async function pushMealIngredientsToShoppingList(
  userId: string,
  input: {
    meal_id: string;
    shopping_list_id?: string;
    new_list_title?: string;
  }
): Promise<{ shoppingListId: string; addedCount: number }> {
  const meals = await listMeals(userId);
  const meal = meals.find((m) => m.id === input.meal_id);
  if (!meal) {
    throw new AppHttpError("Meal plan not found.", 404, "NOT_FOUND");
  }

  let targetListId = input.shopping_list_id;
  if (targetListId) {
    const existingDetail = await getShoppingListDetail(userId, targetListId);
    if (!existingDetail) {
      throw new AppHttpError("Shopping list not found.", 404, "NOT_FOUND");
    }
    if (existingDetail.list.status === "purchased") {
      throw new AppHttpError(
        "Cannot add meal ingredients to a locked purchased list.",
        409,
        "LIST_LOCKED"
      );
    }
  } else {
    const created = await createShoppingList(userId, {
      title: input.new_list_title ?? `Groceries: ${meal.title}`,
      list_type: "custom",
      is_template: false,
    });
    targetListId = created.id;
  }

  let addedCount = 0;
  for (const ing of meal.ingredients_json) {
    await addShoppingListItem(userId, targetListId, {
      item_name: ing.name,
      category: "Meal Ingredients",
      quantity: ing.quantity,
      unit: ing.unit,
      estimated_unit_price_minor: 0,
      notes: `From meal: ${meal.title}`,
    });
    addedCount++;
  }

  return { shoppingListId: targetListId, addedCount };
}
