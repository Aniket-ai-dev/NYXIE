import crypto from "node:crypto";
import { isFirebaseConfigured, isLocalHarnessAllowed } from "@/lib/env";
import { getAdminDb } from "@/lib/firebase/admin";
import { runIdempotentCreate, userCollection } from "@/lib/firebase/firestore";
import { AppHttpError, sanitizePlainText } from "@/lib/security/sanitize";
import {
  getHarnessCollection,
  mutateHarnessCollection,
} from "@/services/database/harness";
import { computeHabitStreaks } from "./streaks";
import type { HabitLogRow, HabitRow, HabitTrackingType } from "./types";

export { computeHabitStreaks };

export async function listHabitsWithLogs(userId: string): Promise<{
  habits: HabitRow[];
  logsByHabit: Record<string, HabitLogRow[]>;
}> {
  let habits: HabitRow[];
  let logs: HabitLogRow[];

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return { habits: [], logsByHabit: {} };
    const [hSnap, lSnap] = await Promise.all([
      userCollection(db, userId, "habits").orderBy("created_at", "asc").get(),
      userCollection(db, userId, "habit_logs")
        .orderBy("log_date_local", "desc")
        .get(),
    ]);
    habits = hSnap.docs
      .map((d) => d.data() as HabitRow)
      .filter((h) => !h.is_archived);
    logs = lSnap.docs.map((d) => d.data() as HabitLogRow);
  } else if (isLocalHarnessAllowed()) {
    habits = getHarnessCollection<HabitRow>("habits", userId).filter(
      (h) => !h.is_archived
    );
    logs = getHarnessCollection<HabitLogRow>("habit_logs", userId);
  } else {
    habits = [];
    logs = [];
  }

  const logsByHabit: Record<string, HabitLogRow[]> = {};
  for (const l of logs) {
    logsByHabit[l.habit_id] = [...(logsByHabit[l.habit_id] ?? []), l];
  }
  return { habits, logsByHabit };
}

export async function getHabitById(
  userId: string,
  habitId: string
): Promise<HabitRow | null> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return null;
    const snap = await userCollection(db, userId, "habits").doc(habitId).get();
    return snap.exists ? (snap.data() as HabitRow) : null;
  }
  if (!isLocalHarnessAllowed()) return null;
  return (
    getHarnessCollection<HabitRow>("habits", userId).find(
      (h) => h.id === habitId
    ) ?? null
  );
}

export async function getHabitLogByDate(
  userId: string,
  habitId: string,
  logDateLocal: string
): Promise<HabitLogRow | null> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return null;
    const safeDate = logDateLocal.replace(/\//g, "-");
    const snap = await userCollection(db, userId, "habit_logs")
      .doc(`${habitId}_${safeDate}`)
      .get();
    return snap.exists ? (snap.data() as HabitLogRow) : null;
  }
  if (!isLocalHarnessAllowed()) return null;
  return (
    getHarnessCollection<HabitLogRow>("habit_logs", userId).find(
      (l) => l.habit_id === habitId && l.log_date_local === logDateLocal
    ) ?? null
  );
}

export async function createHabit(
  userId: string,
  input: {
    title: string;
    description: string;
    tracking_type: HabitTrackingType;
    target_value: number;
    unit_label: string;
    rrule_text: string;
    timezone: string;
  },
  idempotencyKey?: string | null
): Promise<HabitRow> {
  const now = new Date().toISOString();
  const cleanTitle = sanitizePlainText(input.title, 140);
  const cleanDescription = sanitizePlainText(input.description, 500);
  const cleanUnitLabel = sanitizePlainText(input.unit_label, 30);

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const { row } = await runIdempotentCreate<HabitRow>(db, {
      userId,
      collectionName: "habits",
      idempotencyKey,
      buildRow: (docId) => ({
        id: docId,
        user_id: userId,
        ...input,
        title: cleanTitle,
        description: cleanDescription,
        unit_label: cleanUnitLabel,
        is_archived: false,
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      }),
    });
    return row;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  return mutateHarnessCollection<HabitRow>(
    "habits",
    userId,
    (rows, userRows) => {
      if (idempotencyKey) {
        const dup = userRows.find((r) => r.idempotency_key === idempotencyKey);
        if (dup) return { nextRows: rows, result: dup };
      }
      const row: HabitRow = {
        id: crypto.randomUUID(),
        user_id: userId,
        ...input,
        title: cleanTitle,
        description: cleanDescription,
        unit_label: cleanUnitLabel,
        is_archived: false,
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      };
      return { nextRows: [...rows, row], result: row };
    }
  ) as HabitRow;
}

export async function logHabitProgress(
  userId: string,
  habitId: string,
  input: {
    log_date_local: string;
    completed: boolean;
    numeric_value: number;
    duration_minutes: number;
    notes: string;
  },
  idempotencyKey?: string | null
): Promise<HabitLogRow> {
  const now = new Date().toISOString();
  const cleanNotes = sanitizePlainText(input.notes, 500);

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const habitRef = userCollection(db, userId, "habits").doc(habitId);
    const safeDate = input.log_date_local.replace(/\//g, "-");
    const logDocId = `${habitId}_${safeDate}`;
    const logRef = userCollection(db, userId, "habit_logs").doc(logDocId);

    return db.runTransaction(async (tx) => {
      const [habitSnap, existingSnap] = await Promise.all([
        tx.get(habitRef),
        tx.get(logRef),
      ]);
      if (!habitSnap.exists) {
        throw new AppHttpError("Habit not found", 404, "NOT_FOUND");
      }

      const h = habitSnap.data() as HabitRow;
      const isCompleted =
        h.tracking_type === "boolean"
          ? input.completed
          : h.tracking_type === "numeric"
            ? input.numeric_value >= h.target_value
            : input.duration_minutes >= h.target_value;

      const existing = existingSnap.exists
        ? (existingSnap.data() as HabitLogRow)
        : null;
      const next: HabitLogRow = {
        id: logDocId,
        user_id: userId,
        habit_id: habitId,
        log_date_local: input.log_date_local,
        completed: isCompleted,
        numeric_value: input.numeric_value,
        duration_minutes: input.duration_minutes,
        notes: cleanNotes,
        idempotency_key: idempotencyKey ?? null,
        created_at: existing?.created_at ?? now,
        updated_at: now,
      };
      tx.set(logRef, next);
      return next;
    });
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const habit = getHarnessCollection<HabitRow>("habits", userId).find(
    (h) => h.id === habitId
  );
  if (!habit) throw new AppHttpError("Habit not found", 404, "NOT_FOUND");

  const isCompleted =
    habit.tracking_type === "boolean"
      ? input.completed
      : habit.tracking_type === "numeric"
        ? input.numeric_value >= habit.target_value
        : input.duration_minutes >= habit.target_value;

  return mutateHarnessCollection<HabitLogRow>(
    "habit_logs",
    userId,
    (rows) => {
      const existing = rows.find(
        (r) =>
          r.user_id === userId &&
          r.habit_id === habitId &&
          r.log_date_local === input.log_date_local
      );
      const next: HabitLogRow = {
        id: existing?.id ?? crypto.randomUUID(),
        user_id: userId,
        habit_id: habitId,
        log_date_local: input.log_date_local,
        completed: isCompleted,
        numeric_value: input.numeric_value,
        duration_minutes: input.duration_minutes,
        notes: cleanNotes,
        idempotency_key: idempotencyKey ?? null,
        created_at: existing?.created_at ?? now,
        updated_at: now,
      };
      return {
        nextRows: [
          ...rows.filter(
            (r) =>
              !(
                r.user_id === userId &&
                r.habit_id === habitId &&
                r.log_date_local === input.log_date_local
              )
          ),
          next,
        ],
        result: next,
      };
    }
  ) as HabitLogRow;
}

export async function deleteHabit(
  userId: string,
  habitId: string
): Promise<void> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const habitRef = userCollection(db, userId, "habits").doc(habitId);
    const habitSnap = await habitRef.get();
    if (!habitSnap.exists) {
      throw new AppHttpError("Habit not found", 404, "NOT_FOUND");
    }

    const logsSnap = await userCollection(db, userId, "habit_logs")
      .where("habit_id", "==", habitId)
      .get();

    const refs = [habitRef, ...logsSnap.docs.map((d) => d.ref)];
    for (let i = 0; i < refs.length; i += 400) {
      const batch = db.batch();
      for (const ref of refs.slice(i, i + 400)) {
        batch.delete(ref);
      }
      await batch.commit();
    }
    return;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const removed = mutateHarnessCollection<HabitRow>(
    "habits",
    userId,
    (rows) => {
      const exists = rows.some((h) => h.id === habitId && h.user_id === userId);
      if (!exists) return { nextRows: rows, result: false };
      return { nextRows: rows.filter((h) => h.id !== habitId), result: true };
    }
  ) as boolean;
  if (!removed) throw new AppHttpError("Habit not found", 404, "NOT_FOUND");
  mutateHarnessCollection<HabitLogRow>("habit_logs", userId, (rows) => ({
    nextRows: rows.filter(
      (l) => !(l.habit_id === habitId && l.user_id === userId)
    ),
    result: true,
  }));
}

export async function updateHabit(
  userId: string,
  habitId: string,
  patch: Partial<{
    title: string;
    description: string;
    tracking_type: HabitTrackingType;
    target_value: number;
    unit_label: string;
    rrule_text: string;
    timezone: string;
    is_archived: boolean;
  }>
): Promise<HabitRow> {
  const now = new Date().toISOString();
  const sanitizedPatch: Partial<HabitRow> = {
    ...patch,
    ...(patch.title !== undefined
      ? { title: sanitizePlainText(patch.title, 140) }
      : {}),
    ...(patch.description !== undefined
      ? { description: sanitizePlainText(patch.description, 500) }
      : {}),
    ...(patch.unit_label !== undefined
      ? { unit_label: sanitizePlainText(patch.unit_label, 30) }
      : {}),
  };

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const ref = userCollection(db, userId, "habits").doc(habitId);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new AppHttpError("Habit not found", 404, "NOT_FOUND");
    }
    const next: HabitRow = {
      ...(snap.data() as HabitRow),
      ...sanitizedPatch,
      updated_at: now,
    };
    await ref.set(next);
    return next;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const updated = mutateHarnessCollection<HabitRow>(
    "habits",
    userId,
    (rows) => {
      let found: HabitRow | null = null;
      const nextRows = rows.map((h) => {
        if (h.id === habitId && h.user_id === userId) {
          found = { ...h, ...sanitizedPatch, updated_at: now };
          return found;
        }
        return h;
      });
      return { nextRows, result: found };
    }
  ) as HabitRow | null;
  if (!updated) throw new AppHttpError("Habit not found", 404, "NOT_FOUND");
  return updated;
}

export async function deleteHabitLog(
  userId: string,
  habitId: string,
  logDateLocal: string
): Promise<void> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const safeDate = logDateLocal.replace(/\//g, "-");
    await userCollection(db, userId, "habit_logs")
      .doc(`${habitId}_${safeDate}`)
      .delete();
    return;
  }
  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  mutateHarnessCollection<HabitLogRow>("habit_logs", userId, (rows) => ({
    nextRows: rows.filter(
      (l) =>
        !(
          l.user_id === userId &&
          l.habit_id === habitId &&
          l.log_date_local === logDateLocal
        )
    ),
    result: true,
  }));
}
