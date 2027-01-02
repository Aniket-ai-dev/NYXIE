import crypto from "node:crypto";
import { isFirebaseConfigured, isLocalHarnessAllowed } from "@/lib/env";
import { getAdminDb } from "@/lib/firebase/admin";
import { userCollection } from "@/lib/firebase/firestore";
import { AppHttpError, sanitizePlainText } from "@/lib/security/sanitize";
import type { NutritionLogRow } from "@/modules/nutrition/types";
import { getMealEntriesForDateRange, summarizeDailyNutrition } from "@/modules/nutrition/service";
import { listTasks } from "@/modules/routine/service";
import {
  getHarnessCollection,
  mutateHarnessCollection,
} from "@/services/database/harness";
import type {
  DailyLogRow,
  DailyMood,
  DailyWellnessMetrics,
  DailyWellnessSnapshot,
} from "./types";

export function emptyWellnessMetrics(): DailyWellnessMetrics {
  return {
    sleep_minutes: null,
    exercise_minutes: null,
    reading_minutes: null,
    mindfulness_minutes: null,
  };
}

export function buildDefaultDailyLog(
  userId: string,
  dateLocal: string
): DailyLogRow {
  const now = new Date().toISOString();
  return {
    id: dateLocal,
    user_id: userId,
    log_date_local: dateLocal,
    top_3_task_ids: [],
    carried_over_from: null,
    wellness: emptyWellnessMetrics(),
    mood: null,
    wins: [],
    went_well: "",
    difficult: "",
    improve_tomorrow: "",
    reflection: "",
    tomorrow_priorities: [],
    checked_out_at: null,
    created_at: now,
    updated_at: now,
  };
}

function buildDefaultNutritionLog(
  userId: string,
  dateLocal: string
): NutritionLogRow {
  const now = new Date().toISOString();
  return {
    id: dateLocal,
    user_id: userId,
    log_date_local: dateLocal,
    total_calories: 0,
    total_protein_g: 0,
    total_carbs_g: 0,
    total_fat_g: 0,
    water_ml: 0,
    notes: "",
    created_at: now,
    updated_at: now,
  };
}

export async function getDailyLog(
  userId: string,
  dateLocal: string
): Promise<DailyLogRow | null> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return null;
    const snap = await userCollection(db, userId, "daily_logs")
      .doc(dateLocal)
      .get();
    return snap.exists ? (snap.data() as DailyLogRow) : null;
  }
  if (!isLocalHarnessAllowed()) return null;
  return (
    getHarnessCollection<DailyLogRow>("daily_logs", userId).find(
      (d) => d.log_date_local === dateLocal || d.id === dateLocal
    ) ?? null
  );
}

export async function listDailyLogs(
  userId: string,
  options?: { limit?: number }
): Promise<DailyLogRow[]> {
  const cap = Math.min(365, Math.max(1, options?.limit ?? 30));
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return [];
    const snap = await userCollection(db, userId, "daily_logs")
      .orderBy("log_date_local", "desc")
      .limit(cap)
      .get();
    return snap.docs.map((d) => d.data() as DailyLogRow);
  }
  if (!isLocalHarnessAllowed()) return [];
  return getHarnessCollection<DailyLogRow>("daily_logs", userId)
    .sort((a, b) => b.log_date_local.localeCompare(a.log_date_local))
    .slice(0, cap);
}

export interface UpsertDailyLogPatch {
  top_3_task_ids?: string[];
  carried_over_from?: string | null;
  wellness?: Partial<DailyWellnessMetrics>;
  mood?: DailyMood | null;
  wins?: string[];
  went_well?: string;
  difficult?: string;
  improve_tomorrow?: string;
  reflection?: string;
  tomorrow_priorities?: string[];
  mark_checked_out?: boolean;
}

function mergeDailyLog(
  existing: DailyLogRow | null,
  userId: string,
  dateLocal: string,
  patch: UpsertDailyLogPatch,
  now: string
): DailyLogRow {
  const base = existing ?? buildDefaultDailyLog(userId, dateLocal);
  const nextWellness: DailyWellnessMetrics = {
    ...emptyWellnessMetrics(),
    ...base.wellness,
    ...(patch.wellness !== undefined
      ? {
          ...(patch.wellness.sleep_minutes !== undefined
            ? { sleep_minutes: patch.wellness.sleep_minutes }
            : {}),
          ...(patch.wellness.exercise_minutes !== undefined
            ? { exercise_minutes: patch.wellness.exercise_minutes }
            : {}),
          ...(patch.wellness.reading_minutes !== undefined
            ? { reading_minutes: patch.wellness.reading_minutes }
            : {}),
          ...(patch.wellness.mindfulness_minutes !== undefined
            ? { mindfulness_minutes: patch.wellness.mindfulness_minutes }
            : {}),
        }
      : {}),
  };

  return {
    ...base,
    id: dateLocal,
    user_id: userId,
    log_date_local: dateLocal,
    top_3_task_ids:
      patch.top_3_task_ids !== undefined
        ? Array.from(new Set(patch.top_3_task_ids)).slice(0, 3)
        : base.top_3_task_ids,
    carried_over_from:
      patch.carried_over_from !== undefined
        ? patch.carried_over_from
        : base.carried_over_from,
    wellness: nextWellness,
    mood: patch.mood !== undefined ? patch.mood : base.mood,
    wins:
      patch.wins !== undefined
        ? patch.wins.map((w) => sanitizePlainText(w, 200)).filter(Boolean)
        : base.wins,
    went_well:
      patch.went_well !== undefined
        ? sanitizePlainText(patch.went_well, 1000)
        : base.went_well,
    difficult:
      patch.difficult !== undefined
        ? sanitizePlainText(patch.difficult, 1000)
        : base.difficult,
    improve_tomorrow:
      patch.improve_tomorrow !== undefined
        ? sanitizePlainText(patch.improve_tomorrow, 1000)
        : base.improve_tomorrow,
    reflection:
      patch.reflection !== undefined
        ? sanitizePlainText(patch.reflection, 2000)
        : base.reflection,
    tomorrow_priorities:
      patch.tomorrow_priorities !== undefined
        ? patch.tomorrow_priorities
            .map((p) => sanitizePlainText(p, 200))
            .filter(Boolean)
        : base.tomorrow_priorities,
    checked_out_at: patch.mark_checked_out ? now : base.checked_out_at,
    created_at: base.created_at || now,
    updated_at: now,
  };
}

export async function upsertDailyLog(
  userId: string,
  dateLocal: string,
  patch: UpsertDailyLogPatch
): Promise<DailyLogRow> {
  if (patch.top_3_task_ids && patch.top_3_task_ids.length > 0) {
    const ownedTasks = await listTasks(userId);
    const ownedSet = new Set(ownedTasks.map((t) => t.id));
    for (const id of patch.top_3_task_ids) {
      if (!ownedSet.has(id)) {
        throw new AppHttpError(
          "Referenced task does not exist or belongs to another account.",
          404,
          "NOT_FOUND"
        );
      }
    }
  }

  const now = new Date().toISOString();

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const ref = userCollection(db, userId, "daily_logs").doc(dateLocal);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const existing = snap.exists ? (snap.data() as DailyLogRow) : null;
      const next = mergeDailyLog(existing, userId, dateLocal, patch, now);
      tx.set(ref, next);
      return next;
    });
  }

  if (!isLocalHarnessAllowed()) {
    throw new AppHttpError("Database unavailable", 503);
  }
  return mutateHarnessCollection<DailyLogRow>(
    "daily_logs",
    userId,
    (rows) => {
      const existing =
        rows.find(
          (d) =>
            d.user_id === userId &&
            (d.log_date_local === dateLocal || d.id === dateLocal)
        ) ?? null;
      const next = mergeDailyLog(existing, userId, dateLocal, patch, now);
      const nextRows = existing
        ? rows.map((d) =>
            d.user_id === userId && d.id === existing.id ? next : d
          )
        : [...rows, next];
      return { nextRows, result: next };
    }
  ) as DailyLogRow;
}

export async function carryOverDailyTop3(
  userId: string,
  fromDate: string,
  toDate: string,
  taskIds: string[]
): Promise<DailyLogRow> {
  if (fromDate === toDate) {
    throw new AppHttpError(
      "Source and destination dates must differ.",
      422,
      "VALIDATION_ERROR"
    );
  }
  const ownedTasks = await listTasks(userId);
  const unfinishedOwned = new Set(
    ownedTasks
      .filter((t) => t.status !== "completed" && t.status !== "archived")
      .map((t) => t.id)
  );
  const validIds = Array.from(new Set(taskIds))
    .filter((id) => unfinishedOwned.has(id))
    .slice(0, 3);
  if (validIds.length === 0) {
    throw new AppHttpError(
      "No valid unfinished tasks selected for carry-over.",
      422,
      "VALIDATION_ERROR"
    );
  }
  const target = await getDailyLog(userId, toDate);
  const merged = Array.from(
    new Set([...(target?.top_3_task_ids ?? []), ...validIds])
  ).slice(0, 3);
  return upsertDailyLog(userId, toDate, {
    top_3_task_ids: merged,
    carried_over_from: fromDate,
  });
}

export async function getNutritionLog(
  userId: string,
  dateLocal: string
): Promise<NutritionLogRow | null> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return null;
    const snap = await userCollection(db, userId, "nutrition_logs")
      .doc(dateLocal)
      .get();
    return snap.exists ? (snap.data() as NutritionLogRow) : null;
  }
  if (!isLocalHarnessAllowed()) return null;
  return (
    getHarnessCollection<NutritionLogRow>("nutrition_logs", userId).find(
      (n) => n.log_date_local === dateLocal || n.id === dateLocal
    ) ?? null
  );
}

/**
 * Updates strictly nutrition_logs/{dateLocal} (macros, water_ml, notes).
 * Unrelated lifestyle metrics live on daily_logs/{dateLocal}.wellness.
 */
export async function updateNutritionLogHydration(
  userId: string,
  dateLocal: string,
  input: {
    water_ml?: number;
    water_delta_ml?: number;
    notes?: string;
  }
): Promise<NutritionLogRow> {
  const now = new Date().toISOString();
  const apply = (existing: NutritionLogRow | null): NutritionLogRow => {
    const base = existing ?? buildDefaultNutritionLog(userId, dateLocal);
    let nextWater = base.water_ml ?? 0;
    if (typeof input.water_ml === "number") {
      nextWater = input.water_ml;
    } else if (typeof input.water_delta_ml === "number") {
      nextWater = nextWater + input.water_delta_ml;
    }
    nextWater = Math.max(0, Math.min(15_000, Math.round(nextWater)));
    return {
      ...base,
      id: dateLocal,
      user_id: userId,
      log_date_local: dateLocal,
      water_ml: nextWater,
      notes:
        input.notes !== undefined
          ? sanitizePlainText(input.notes, 500)
          : base.notes,
      created_at: base.created_at || now,
      updated_at: now,
    };
  };

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const ref = userCollection(db, userId, "nutrition_logs").doc(dateLocal);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const next = apply(snap.exists ? (snap.data() as NutritionLogRow) : null);
      tx.set(ref, next);
      return next;
    });
  }

  if (!isLocalHarnessAllowed()) {
    throw new AppHttpError("Database unavailable", 503);
  }
  return mutateHarnessCollection<NutritionLogRow>(
    "nutrition_logs",
    userId,
    (rows) => {
      const existing =
        rows.find(
          (n) =>
            n.user_id === userId &&
            (n.log_date_local === dateLocal || n.id === dateLocal)
        ) ?? null;
      const next = apply(existing);
      const nextRows = existing
        ? rows.map((n) =>
            n.user_id === userId && n.id === existing.id ? next : n
          )
        : [...rows, next];
      return { nextRows, result: next };
    }
  ) as NutritionLogRow;
}

export async function getDailyWellnessSnapshot(
  userId: string,
  dateLocal: string,
  timezone: string
): Promise<DailyWellnessSnapshot> {
  const [nutritionLog, dailyLog, dayEntries] = await Promise.all([
    getNutritionLog(userId, dateLocal),
    getDailyLog(userId, dateLocal),
    getMealEntriesForDateRange(userId, dateLocal, dateLocal, timezone),
  ]);
  const summary = summarizeDailyNutrition(dayEntries, timezone, dateLocal);
  return {
    date_local: dateLocal,
    water_ml: nutritionLog?.water_ml ?? 0,
    nutrition_totals: {
      calories: summary.calories,
      protein_g: summary.protein_g,
      carbs_g: summary.carbs_g,
      fat_g: summary.fat_g,
    },
    wellness: {
      ...emptyWellnessMetrics(),
      ...(dailyLog?.wellness ?? {}),
    },
  };
}

/**
 * Unified wellness router:
 * - water_ml / water_delta_ml -> nutrition_logs/{dateLocal}
 * - sleep_minutes / exercise_minutes / reading_minutes / mindfulness_minutes -> daily_logs/{dateLocal}.wellness
 */
export async function updateDailyWellness(
  userId: string,
  dateLocal: string,
  timezone: string,
  patch: {
    water_ml?: number;
    water_delta_ml?: number;
    sleep_minutes?: number | null;
    exercise_minutes?: number | null;
    reading_minutes?: number | null;
    mindfulness_minutes?: number | null;
  }
): Promise<DailyWellnessSnapshot> {
  const hasWater =
    patch.water_ml !== undefined || patch.water_delta_ml !== undefined;
  const hasWellness =
    patch.sleep_minutes !== undefined ||
    patch.exercise_minutes !== undefined ||
    patch.reading_minutes !== undefined ||
    patch.mindfulness_minutes !== undefined;

  await Promise.all([
    hasWater
      ? updateNutritionLogHydration(userId, dateLocal, {
          water_ml: patch.water_ml,
          water_delta_ml: patch.water_delta_ml,
        })
      : Promise.resolve(null),
    hasWellness
      ? upsertDailyLog(userId, dateLocal, {
          wellness: {
            ...(patch.sleep_minutes !== undefined
              ? { sleep_minutes: patch.sleep_minutes }
              : {}),
            ...(patch.exercise_minutes !== undefined
              ? { exercise_minutes: patch.exercise_minutes }
              : {}),
            ...(patch.reading_minutes !== undefined
              ? { reading_minutes: patch.reading_minutes }
              : {}),
            ...(patch.mindfulness_minutes !== undefined
              ? { mindfulness_minutes: patch.mindfulness_minutes }
              : {}),
          },
        })
      : Promise.resolve(null),
  ]);

  return getDailyWellnessSnapshot(userId, dateLocal, timezone);
}

export function generateDailyLogId(dateLocal: string): string {
  return dateLocal || crypto.randomUUID();
}
