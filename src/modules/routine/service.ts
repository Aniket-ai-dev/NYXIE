import crypto from "node:crypto";
import { isFirebaseConfigured, isLocalHarnessAllowed } from "@/lib/env";
import { getAdminDb } from "@/lib/firebase/admin";
import {
  readIdempotencyRecord,
  runIdempotentCreate,
  userCollection,
  writeIdempotencyRecord,
} from "@/lib/firebase/firestore";
import { computeChangedFields } from "@/lib/offline/conflict";
import { AppHttpError, sanitizePlainText } from "@/lib/security/sanitize";
import { enqueueNotificationJob } from "@/modules/notifications/scheduler";
import {
  getHarnessCollection,
  mutateHarnessCollection,
} from "@/services/database/harness";
import type {
  ReminderCategory,
  ReminderRow,
  ReminderStatus,
  RoutineItemRow,
  RoutineRow,
  TaskChecklistItem,
  TaskColorTag,
  TaskPriority,
  TaskRow,
  TaskStatus,
} from "./types";

// ============================================================================
// Tasks
// ============================================================================

export async function listTasks(userId: string): Promise<TaskRow[]> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const snap = await userCollection(db, userId, "tasks").get();
    return (snap.docs.map((d) => d.data()) as TaskRow[]).sort((a, b) =>
      (a.due_at ?? "9999").localeCompare(b.due_at ?? "9999")
    );
  }
  if (!isLocalHarnessAllowed()) return [];
  return getHarnessCollection<TaskRow>("tasks", userId).sort((a, b) =>
    (a.due_at ?? "9999").localeCompare(b.due_at ?? "9999")
  );
}

export async function getTaskById(
  userId: string,
  taskId: string
): Promise<TaskRow | null> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const snap = await userCollection(db, userId, "tasks").doc(taskId).get();
    return snap.exists ? (snap.data() as TaskRow) : null;
  }
  if (!isLocalHarnessAllowed()) return null;
  return (
    getHarnessCollection<TaskRow>("tasks", userId).find(
      (t) => t.id === taskId
    ) ?? null
  );
}

function sanitizeChecklist(
  checklist?: TaskChecklistItem[]
): TaskChecklistItem[] | undefined {
  if (!checklist) return undefined;
  return checklist.map((item) => ({
    id: sanitizePlainText(item.id, 64) || crypto.randomUUID(),
    label: sanitizePlainText(item.label, 160),
    done: Boolean(item.done),
  }));
}

export async function createTask(
  userId: string,
  input: {
    title: string;
    notes: string;
    category: string;
    priority: TaskPriority;
    status: TaskStatus;
    due_at?: string | null;
    start_at?: string | null;
    end_at?: string | null;
    estimated_minutes?: number | null;
    rrule_text?: string | null;
    timezone: string;
    color_tag?: TaskColorTag | null;
    checklist?: TaskChecklistItem[];
  },
  idempotencyKey?: string | null
): Promise<TaskRow> {
  const now = new Date().toISOString();
  const cleanTitle = sanitizePlainText(input.title, 160);
  const cleanChecklist = sanitizeChecklist(input.checklist) ?? [];

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const { row } = await runIdempotentCreate<TaskRow>(db, {
      userId,
      collectionName: "tasks",
      idempotencyKey,
      buildRow: (docId) => ({
        id: docId,
        user_id: userId,
        title: cleanTitle,
        notes: sanitizePlainText(input.notes, 2000),
        category: sanitizePlainText(input.category, 60),
        priority: input.priority,
        status: input.status,
        due_at: input.due_at ?? null,
        start_at: input.start_at ?? null,
        end_at: input.end_at ?? null,
        estimated_minutes: input.estimated_minutes ?? null,
        rrule_text: input.rrule_text ?? null,
        timezone: input.timezone,
        snoozed_until: null,
        completed_at: input.status === "completed" ? now : null,
        color_tag: input.color_tag ?? null,
        checklist: cleanChecklist,
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      }),
    });
    return row;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  return mutateHarnessCollection<TaskRow>("tasks", userId, (allRows, userRows) => {
    if (idempotencyKey) {
      const dup = userRows.find((r) => r.idempotency_key === idempotencyKey);
      if (dup) return { nextRows: allRows, result: dup };
    }
    const row: TaskRow = {
      id: crypto.randomUUID(),
      user_id: userId,
      title: cleanTitle,
      notes: sanitizePlainText(input.notes, 2000),
      category: sanitizePlainText(input.category, 60),
      priority: input.priority,
      status: input.status,
      due_at: input.due_at ?? null,
      start_at: input.start_at ?? null,
      end_at: input.end_at ?? null,
      estimated_minutes: input.estimated_minutes ?? null,
      rrule_text: input.rrule_text ?? null,
      timezone: input.timezone,
      snoozed_until: null,
      completed_at: input.status === "completed" ? now : null,
      color_tag: input.color_tag ?? null,
      checklist: cleanChecklist,
      idempotency_key: idempotencyKey ?? null,
      created_at: now,
      updated_at: now,
    };
    return { nextRows: [...allRows, row], result: row };
  }) as TaskRow;
}

export async function updateTask(
  userId: string,
  taskId: string,
  patch: Partial<
    Pick<
      TaskRow,
      | "title"
      | "notes"
      | "category"
      | "priority"
      | "status"
      | "due_at"
      | "start_at"
      | "end_at"
      | "estimated_minutes"
      | "rrule_text"
      | "timezone"
      | "snoozed_until"
      | "completed_at"
      | "color_tag"
      | "checklist"
    >
  > & { append_note?: string; expected_updated_at?: string },
  idempotencyKey?: string | null
): Promise<TaskRow> {
  const {
    append_note: rawAppendNote,
    expected_updated_at: expectedUpdatedAt,
    ...docPatch
  } = patch;
  const appendNote = rawAppendNote ? sanitizePlainText(rawAppendNote, 500) : "";
  const now = new Date().toISOString();
  const completedAtPatch =
    docPatch.status === "completed"
      ? docPatch.completed_at ?? now
      : docPatch.status !== undefined
        ? null
        : docPatch.completed_at;

  const mergeNotes = (existingNotes: string) => {
    const base = docPatch.notes !== undefined ? docPatch.notes : existingNotes;
    if (!appendNote) return base;
    return (base ? `${base}\n\n${appendNote}` : appendNote).slice(0, 2000);
  };

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const ref = userCollection(db, userId, "tasks").doc(taskId);
    return db.runTransaction(async (tx) => {
      const idem = await readIdempotencyRecord(
        tx,
        db,
        userId,
        `tasks:patch:${taskId}`,
        idempotencyKey
      );
      if (idem?.response) {
        return idem.response as TaskRow;
      }
      const snap = await tx.get(ref);
      if (!snap.exists) throw new AppHttpError("Task not found", 404, "NOT_FOUND");
      const cur = snap.data() as TaskRow;
      if (expectedUpdatedAt && cur.updated_at !== expectedUpdatedAt) {
        throw new AppHttpError(
          "Task was updated on another device.",
          409,
          "EDIT_CONFLICT",
          undefined,
          {
            serverVersion: cur as unknown as Record<string, unknown>,
            clientPatch: docPatch as Record<string, unknown>,
            changedFields: computeChangedFields(
              cur as unknown as Record<string, unknown>,
              docPatch as Record<string, unknown>
            ),
          }
        );
      }
      const sanitizedChecklist = sanitizeChecklist(docPatch.checklist);
      const next: TaskRow = {
        ...cur,
        ...docPatch,
        notes: mergeNotes(cur.notes),
        title:
          docPatch.title !== undefined
            ? sanitizePlainText(docPatch.title, 160)
            : cur.title,
        checklist:
          sanitizedChecklist !== undefined ? sanitizedChecklist : cur.checklist,
        completed_at:
          completedAtPatch !== undefined ? completedAtPatch : cur.completed_at,
        updated_at: now,
      };
      tx.set(ref, next);
      writeIdempotencyRecord(
        tx,
        db,
        userId,
        `tasks:patch:${taskId}`,
        "PATCH",
        "tasks",
        taskId,
        idempotencyKey,
        next
      );
      return next;
    });
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const sanitizedChecklist = sanitizeChecklist(docPatch.checklist);
  const updated = mutateHarnessCollection<TaskRow>("tasks", userId, (allRows) => {
    let found: TaskRow | null = null;
    const nextRows = allRows.map((t) => {
      if (t.id === taskId && t.user_id === userId) {
        if (expectedUpdatedAt && t.updated_at !== expectedUpdatedAt) {
          throw new AppHttpError(
            "Task was updated on another device.",
            409,
            "EDIT_CONFLICT",
            undefined,
            {
              serverVersion: t as unknown as Record<string, unknown>,
              clientPatch: docPatch as Record<string, unknown>,
              changedFields: computeChangedFields(
                t as unknown as Record<string, unknown>,
                docPatch as Record<string, unknown>
              ),
            }
          );
        }
        found = {
          ...t,
          ...docPatch,
          notes: mergeNotes(t.notes),
          title:
            docPatch.title !== undefined
              ? sanitizePlainText(docPatch.title, 160)
              : t.title,
          checklist:
            sanitizedChecklist !== undefined ? sanitizedChecklist : t.checklist,
          completed_at:
            completedAtPatch !== undefined ? completedAtPatch : t.completed_at,
          updated_at: now,
        };
        return found;
      }
      return t;
    });
    return { nextRows, result: found };
  }) as TaskRow | null;
  if (!updated) throw new AppHttpError("Task not found", 404, "NOT_FOUND");
  return updated;
}

export async function deleteTask(
  userId: string,
  taskId: string,
  idempotencyKey?: string | null
): Promise<void> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const ref = userCollection(db, userId, "tasks").doc(taskId);
    await db.runTransaction(async (tx) => {
      const idem = await readIdempotencyRecord(
        tx,
        db,
        userId,
        `tasks:delete:${taskId}`,
        idempotencyKey
      );
      if (idem) return;
      const snap = await tx.get(ref);
      if (!snap.exists) throw new AppHttpError("Task not found", 404, "NOT_FOUND");
      tx.delete(ref);
      writeIdempotencyRecord(
        tx,
        db,
        userId,
        `tasks:delete:${taskId}`,
        "DELETE",
        "tasks",
        taskId,
        idempotencyKey,
        { deleted: true }
      );
    });
    return;
  }
  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const removed = mutateHarnessCollection<TaskRow>("tasks", userId, (allRows) => {
    const exists = allRows.some((t) => t.id === taskId && t.user_id === userId);
    if (!exists) return { nextRows: allRows, result: false };
    return { nextRows: allRows.filter((t) => t.id !== taskId), result: true };
  }) as boolean;
  if (!removed) throw new AppHttpError("Task not found", 404, "NOT_FOUND");
}

// ============================================================================
// Routines & Routine Items
// ============================================================================

export async function listRoutines(userId: string): Promise<{
  routines: RoutineRow[];
  itemsByRoutine: Record<string, RoutineItemRow[]>;
}> {
  let routines: RoutineRow[];
  let items: RoutineItemRow[];

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const [rSnap, iSnap] = await Promise.all([
      userCollection(db, userId, "routines").orderBy("sort_order", "asc").get(),
      userCollection(db, userId, "routine_items")
        .orderBy("sort_order", "asc")
        .get(),
    ]);
    routines = rSnap.docs.map((d) => d.data()) as RoutineRow[];
    items = iSnap.docs.map((d) => d.data()) as RoutineItemRow[];
  } else if (isLocalHarnessAllowed()) {
    routines = getHarnessCollection<RoutineRow>("routines", userId).sort(
      (a, b) => a.sort_order - b.sort_order
    );
    items = getHarnessCollection<RoutineItemRow>("routine_items", userId).sort(
      (a, b) => a.sort_order - b.sort_order
    );
  } else {
    routines = [];
    items = [];
  }

  const itemsByRoutine: Record<string, RoutineItemRow[]> = {};
  for (const item of items) {
    itemsByRoutine[item.routine_id] = [
      ...(itemsByRoutine[item.routine_id] ?? []),
      item,
    ];
  }
  return { routines, itemsByRoutine };
}

export async function getRoutineById(
  userId: string,
  routineId: string
): Promise<RoutineRow | null> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const snap = await userCollection(db, userId, "routines")
      .doc(routineId)
      .get();
    return snap.exists ? (snap.data() as RoutineRow) : null;
  }
  if (!isLocalHarnessAllowed()) return null;
  return (
    getHarnessCollection<RoutineRow>("routines", userId).find(
      (r) => r.id === routineId
    ) ?? null
  );
}

export async function getRoutineItemById(
  userId: string,
  routineId: string,
  itemId: string
): Promise<RoutineItemRow | null> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const snap = await userCollection(db, userId, "routine_items")
      .doc(itemId)
      .get();
    if (!snap.exists) return null;
    const row = snap.data() as RoutineItemRow;
    return row.routine_id === routineId ? row : null;
  }
  if (!isLocalHarnessAllowed()) return null;
  return (
    getHarnessCollection<RoutineItemRow>("routine_items", userId).find(
      (i) => i.id === itemId && i.routine_id === routineId
    ) ?? null
  );
}

export async function createRoutine(
  userId: string,
  input: {
    title: string;
    description: string;
    is_template: boolean;
    is_paused: boolean;
    rrule_text: string;
    timezone: string;
    start_time_local: string;
    sort_order: number;
  },
  idempotencyKey?: string | null
): Promise<RoutineRow> {
  const now = new Date().toISOString();
  const cleanTitle = sanitizePlainText(input.title, 140);

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const { row } = await runIdempotentCreate<RoutineRow>(db, {
      userId,
      collectionName: "routines",
      idempotencyKey,
      buildRow: (docId) => ({
        id: docId,
        user_id: userId,
        title: cleanTitle,
        description: sanitizePlainText(input.description, 1000),
        is_template: input.is_template,
        is_paused: input.is_paused,
        rrule_text: input.rrule_text,
        timezone: input.timezone,
        start_time_local: input.start_time_local,
        sort_order: input.sort_order,
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      }),
    });
    return row;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  return mutateHarnessCollection<RoutineRow>(
    "routines",
    userId,
    (allRows, userRows) => {
      if (idempotencyKey) {
        const dup = userRows.find((r) => r.idempotency_key === idempotencyKey);
        if (dup) return { nextRows: allRows, result: dup };
      }
      const row: RoutineRow = {
        id: crypto.randomUUID(),
        user_id: userId,
        title: cleanTitle,
        description: sanitizePlainText(input.description, 1000),
        is_template: input.is_template,
        is_paused: input.is_paused,
        rrule_text: input.rrule_text,
        timezone: input.timezone,
        start_time_local: input.start_time_local,
        sort_order: input.sort_order,
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      };
      return { nextRows: [...allRows, row], result: row };
    }
  ) as RoutineRow;
}

export async function updateRoutine(
  userId: string,
  routineId: string,
  patch: Partial<
    Pick<
      RoutineRow,
      | "title"
      | "description"
      | "is_paused"
      | "rrule_text"
      | "timezone"
      | "start_time_local"
      | "sort_order"
    >
  >
): Promise<RoutineRow> {
  const now = new Date().toISOString();
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const ref = userCollection(db, userId, "routines").doc(routineId);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new AppHttpError("Routine not found", 404, "NOT_FOUND");
    }
    const next: RoutineRow = {
      ...(snap.data() as RoutineRow),
      ...patch,
      updated_at: now,
    };
    await ref.set(next);
    return next;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const updated = mutateHarnessCollection<RoutineRow>(
    "routines",
    userId,
    (allRows) => {
      let found: RoutineRow | null = null;
      const nextRows = allRows.map((r) => {
        if (r.id === routineId && r.user_id === userId) {
          found = { ...r, ...patch, updated_at: now };
          return found;
        }
        return r;
      });
      return { nextRows, result: found };
    }
  ) as RoutineRow | null;
  if (!updated) throw new AppHttpError("Routine not found", 404, "NOT_FOUND");
  return updated;
}

export async function deleteRoutine(
  userId: string,
  routineId: string
): Promise<void> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const ref = userCollection(db, userId, "routines").doc(routineId);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new AppHttpError("Routine not found", 404, "NOT_FOUND");
    }
    const itemsSnap = await userCollection(db, userId, "routine_items")
      .where("routine_id", "==", routineId)
      .get();
    const batch = db.batch();
    itemsSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(ref);
    await batch.commit();
    return;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const removed = mutateHarnessCollection<RoutineRow>(
    "routines",
    userId,
    (allRows) => {
      const exists = allRows.some(
        (r) => r.id === routineId && r.user_id === userId
      );
      if (!exists) return { nextRows: allRows, result: false };
      return { nextRows: allRows.filter((r) => r.id !== routineId), result: true };
    }
  ) as boolean;
  if (!removed) throw new AppHttpError("Routine not found", 404, "NOT_FOUND");
  mutateHarnessCollection<RoutineItemRow>(
    "routine_items",
    userId,
    (allRows) => ({
      nextRows: allRows.filter(
        (i) => !(i.routine_id === routineId && i.user_id === userId)
      ),
      result: true,
    })
  );
}

export async function deleteRoutineItem(
  userId: string,
  routineId: string,
  itemId: string
): Promise<void> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const ref = userCollection(db, userId, "routine_items").doc(itemId);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new AppHttpError("Routine step not found", 404, "NOT_FOUND");
    }
    const cur = snap.data() as RoutineItemRow;
    if (cur.routine_id !== routineId) {
      throw new AppHttpError("Routine step not found", 404, "NOT_FOUND");
    }
    await ref.delete();
    return;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const removed = mutateHarnessCollection<RoutineItemRow>(
    "routine_items",
    userId,
    (allRows) => {
      const exists = allRows.some(
        (i) =>
          i.id === itemId && i.routine_id === routineId && i.user_id === userId
      );
      if (!exists) return { nextRows: allRows, result: false };
      return {
        nextRows: allRows.filter(
          (i) =>
            !(
              i.id === itemId &&
              i.routine_id === routineId &&
              i.user_id === userId
            )
        ),
        result: true,
      };
    }
  ) as boolean;
  if (!removed) {
    throw new AppHttpError("Routine step not found", 404, "NOT_FOUND");
  }
}

export async function addRoutineItem(
  userId: string,
  routineId: string,
  input: {
    title: string;
    duration_minutes: number;
    time_offset_minutes: number;
    sort_order: number;
    notes: string;
  },
  idempotencyKey?: string | null
): Promise<RoutineItemRow> {
  const now = new Date().toISOString();
  const cleanTitle = sanitizePlainText(input.title, 140);

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const routineSnap = await userCollection(db, userId, "routines")
      .doc(routineId)
      .get();
    if (!routineSnap.exists) {
      throw new AppHttpError("Routine not found", 404, "NOT_FOUND");
    }

    const { row } = await runIdempotentCreate<RoutineItemRow>(db, {
      userId,
      collectionName: "routine_items",
      idempotencyKey,
      buildRow: (docId) => ({
        id: docId,
        user_id: userId,
        routine_id: routineId,
        title: cleanTitle,
        duration_minutes: input.duration_minutes,
        time_offset_minutes: input.time_offset_minutes,
        sort_order: input.sort_order,
        notes: sanitizePlainText(input.notes, 500),
        last_completed_date_local: null,
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      }),
    });
    return row;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const ownsRoutine = getHarnessCollection<RoutineRow>("routines", userId).some(
    (r) => r.id === routineId
  );
  if (!ownsRoutine) throw new AppHttpError("Routine not found", 404, "NOT_FOUND");

  return mutateHarnessCollection<RoutineItemRow>(
    "routine_items",
    userId,
    (allRows, userRows) => {
      if (idempotencyKey) {
        const dup = userRows.find((r) => r.idempotency_key === idempotencyKey);
        if (dup) return { nextRows: allRows, result: dup };
      }
      const row: RoutineItemRow = {
        id: crypto.randomUUID(),
        user_id: userId,
        routine_id: routineId,
        title: cleanTitle,
        duration_minutes: input.duration_minutes,
        time_offset_minutes: input.time_offset_minutes,
        sort_order: input.sort_order,
        notes: sanitizePlainText(input.notes, 500),
        last_completed_date_local: null,
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      };
      return { nextRows: [...allRows, row], result: row };
    }
  ) as RoutineItemRow;
}

export async function updateRoutineItem(
  userId: string,
  routineId: string,
  itemId: string,
  patch: Partial<
    Pick<
      RoutineItemRow,
      | "title"
      | "duration_minutes"
      | "time_offset_minutes"
      | "sort_order"
      | "notes"
      | "last_completed_date_local"
    >
  >
): Promise<RoutineItemRow> {
  const now = new Date().toISOString();
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const ref = userCollection(db, userId, "routine_items").doc(itemId);
    const snap = await ref.get();
    if (!snap.exists) throw new AppHttpError("Routine step not found", 404);
    const cur = snap.data() as RoutineItemRow;
    if (cur.routine_id !== routineId) {
      throw new AppHttpError("Routine step not found", 404);
    }
    const next: RoutineItemRow = { ...cur, ...patch, updated_at: now };
    await ref.set(next);
    return next;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const updated = mutateHarnessCollection<RoutineItemRow>(
    "routine_items",
    userId,
    (allRows) => {
      let found: RoutineItemRow | null = null;
      const nextRows = allRows.map((i) => {
        if (
          i.id === itemId &&
          i.routine_id === routineId &&
          i.user_id === userId
        ) {
          found = { ...i, ...patch, updated_at: now };
          return found;
        }
        return i;
      });
      return { nextRows, result: found };
    }
  ) as RoutineItemRow | null;
  if (!updated) throw new AppHttpError("Routine step not found", 404);
  return updated;
}

// ============================================================================
// Reminders
// ============================================================================

export async function listReminders(userId: string): Promise<ReminderRow[]> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const snap = await userCollection(db, userId, "reminders")
      .orderBy("remind_at", "asc")
      .get();
    return snap.docs.map((d) => d.data()) as ReminderRow[];
  }
  if (!isLocalHarnessAllowed()) return [];
  return getHarnessCollection<ReminderRow>("reminders", userId).sort((a, b) =>
    a.remind_at.localeCompare(b.remind_at)
  );
}

export async function getReminderById(
  userId: string,
  reminderId: string
): Promise<ReminderRow | null> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const snap = await userCollection(db, userId, "reminders")
      .doc(reminderId)
      .get();
    return snap.exists ? (snap.data() as ReminderRow) : null;
  }
  if (!isLocalHarnessAllowed()) return null;
  return (
    getHarnessCollection<ReminderRow>("reminders", userId).find(
      (r) => r.id === reminderId
    ) ?? null
  );
}

export async function createReminder(
  userId: string,
  input: {
    title: string;
    notes: string;
    category: ReminderCategory;
    remind_at: string;
    rrule_text?: string | null;
    timezone: string;
    related_entity_type?: string | null;
    related_entity_id?: string | null;
  },
  idempotencyKey?: string | null
): Promise<ReminderRow> {
  const now = new Date().toISOString();
  const cleanTitle = sanitizePlainText(input.title, 160);

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const { row, deduplicated } = await runIdempotentCreate<ReminderRow>(db, {
      userId,
      collectionName: "reminders",
      idempotencyKey,
      buildRow: (docId) => ({
        id: docId,
        user_id: userId,
        title: cleanTitle,
        notes: sanitizePlainText(input.notes, 1000),
        category: input.category,
        remind_at: input.remind_at,
        rrule_text: input.rrule_text ?? null,
        timezone: input.timezone,
        status: "active",
        snoozed_until: null,
        related_entity_type: input.related_entity_type ?? null,
        related_entity_id: input.related_entity_id ?? null,
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      }),
    });

    if (!deduplicated) {
      await enqueueNotificationJob({
        userId,
        reminderId: row.id,
        category: row.category,
        title: row.title,
        body: row.notes,
        scheduledForUtc: row.remind_at,
        dedupeKey: `reminder:${row.id}:${row.remind_at}`,
        actionUrl: "/reminders",
      });
    }
    return row;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const created = mutateHarnessCollection<ReminderRow>(
    "reminders",
    userId,
    (allRows, userRows) => {
      if (idempotencyKey) {
        const dup = userRows.find((r) => r.idempotency_key === idempotencyKey);
        if (dup) return { nextRows: allRows, result: dup };
      }
      const row: ReminderRow = {
        id: crypto.randomUUID(),
        user_id: userId,
        title: cleanTitle,
        notes: sanitizePlainText(input.notes, 1000),
        category: input.category,
        remind_at: input.remind_at,
        rrule_text: input.rrule_text ?? null,
        timezone: input.timezone,
        status: "active",
        snoozed_until: null,
        related_entity_type: input.related_entity_type ?? null,
        related_entity_id: input.related_entity_id ?? null,
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      };
      return { nextRows: [...allRows, row], result: row };
    }
  ) as ReminderRow;

  await enqueueNotificationJob({
    userId,
    reminderId: created.id,
    category: created.category,
    title: created.title,
    body: created.notes,
    scheduledForUtc: created.remind_at,
    dedupeKey: `reminder:${created.id}:${created.remind_at}`,
    actionUrl: "/reminders",
  });

  return created;
}

export async function updateReminder(
  userId: string,
  reminderId: string,
  patch: Partial<{
    title: string;
    notes: string;
    category: ReminderCategory;
    remind_at: string;
    rrule_text: string | null;
    timezone: string;
    status: ReminderStatus;
    snoozed_until: string | null;
  }>
): Promise<ReminderRow> {
  const now = new Date().toISOString();
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const ref = userCollection(db, userId, "reminders").doc(reminderId);
    const snap = await ref.get();
    if (!snap.exists) throw new AppHttpError("Reminder not found", 404);
    const prev = snap.data() as ReminderRow;
    const next: ReminderRow = {
      ...prev,
      ...patch,
      updated_at: now,
    };
    await ref.set(next);

    const scheduleChanged =
      patch.remind_at !== undefined && patch.remind_at !== prev.remind_at;
    const contentChanged =
      (patch.title !== undefined && patch.title !== prev.title) ||
      (patch.notes !== undefined && patch.notes !== prev.notes) ||
      (patch.category !== undefined && patch.category !== prev.category);
    const dismissed = patch.status === "dismissed" || patch.status === "completed";
    const reactivated =
      (prev.status === "dismissed" || prev.status === "completed") &&
      (next.status === "active" || next.status === "snoozed");
    if (scheduleChanged || dismissed || contentChanged || reactivated) {
      const jobsSnap = await db
        .collection("notification_jobs")
        .where("user_id", "==", userId)
        .where("reminder_id", "==", reminderId)
        .get();
      const pendingOrDeferred = jobsSnap.docs.filter((doc) => {
        const st = (doc.data() as { status?: string }).status;
        return st === "pending" || st === "deferred";
      });
      if (scheduleChanged || dismissed) {
        if (pendingOrDeferred.length > 0) {
          const batch = db.batch();
          pendingOrDeferred.forEach((doc) =>
            batch.update(doc.ref, { status: "cancelled", updated_at: now })
          );
          await batch.commit();
        }
        if (!dismissed && next.status !== "dismissed" && next.status !== "completed" && scheduleChanged) {
          await enqueueNotificationJob({
            userId,
            reminderId: next.id,
            category: next.category,
            title: next.title,
            body: next.notes,
            scheduledForUtc: next.remind_at,
            dedupeKey: `reminder:${next.id}:${next.remind_at}`,
            actionUrl: "/reminders",
          });
        }
      } else if (contentChanged && !dismissed) {
        if (pendingOrDeferred.length > 0) {
          const batch = db.batch();
          pendingOrDeferred.forEach((doc) =>
            batch.update(doc.ref, {
              title: next.title,
              body: next.notes,
              category: next.category,
              updated_at: now,
            })
          );
          await batch.commit();
        }
      }
      if (reactivated && !scheduleChanged && next.remind_at > now) {
        await enqueueNotificationJob({
          userId,
          reminderId: next.id,
          category: next.category,
          title: next.title,
          body: next.notes,
          scheduledForUtc: next.remind_at,
          dedupeKey: `reminder:${next.id}:${next.remind_at}:reactivated:${now}`,
          actionUrl: "/reminders",
        });
      }
    }
    return next;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  let previous: ReminderRow | null = null;
  const updated = mutateHarnessCollection<ReminderRow>(
    "reminders",
    userId,
    (allRows) => {
      let found: ReminderRow | null = null;
      const nextRows = allRows.map((r) => {
        if (r.id === reminderId && r.user_id === userId) {
          previous = r;
          found = { ...r, ...patch, updated_at: now };
          return found;
        }
        return r;
      });
      return { nextRows, result: found };
    }
  ) as ReminderRow | null;
  if (!updated || !previous) throw new AppHttpError("Reminder not found", 404);

  const prevRow = previous as ReminderRow;
  const scheduleChanged =
    patch.remind_at !== undefined && patch.remind_at !== prevRow.remind_at;
  const contentChanged =
    (patch.title !== undefined && patch.title !== prevRow.title) ||
    (patch.notes !== undefined && patch.notes !== prevRow.notes) ||
    (patch.category !== undefined && patch.category !== prevRow.category);
  const dismissed = patch.status === "dismissed" || patch.status === "completed";
  const reactivated =
    (prevRow.status === "dismissed" || prevRow.status === "completed") &&
    (updated.status === "active" || updated.status === "snoozed");
  if (scheduleChanged || dismissed || contentChanged || reactivated) {
    if (scheduleChanged || dismissed) {
      mutateHarnessCollection<{
        id: string;
        user_id: string;
        reminder_id?: string | null;
        status: string;
        updated_at: string;
      }>("notification_jobs", userId, (allRows) => ({
        nextRows: allRows.map((j) =>
          j.user_id === userId &&
          j.reminder_id === reminderId &&
          (j.status === "pending" || j.status === "deferred")
            ? { ...j, status: "cancelled", updated_at: now }
            : j
        ),
        result: true,
      }));
      if (!dismissed && updated.status !== "dismissed" && updated.status !== "completed" && scheduleChanged) {
        await enqueueNotificationJob({
          userId,
          reminderId: updated.id,
          category: updated.category,
          title: updated.title,
          body: updated.notes,
          scheduledForUtc: updated.remind_at,
          dedupeKey: `reminder:${updated.id}:${updated.remind_at}`,
          actionUrl: "/reminders",
        });
      }
    } else if (contentChanged && !dismissed) {
      mutateHarnessCollection<{
        id: string;
        user_id: string;
        reminder_id?: string | null;
        status: string;
        title?: string;
        body?: string;
        category?: string;
        updated_at: string;
      }>("notification_jobs", userId, (allRows) => ({
        nextRows: allRows.map((j) =>
          j.user_id === userId &&
          j.reminder_id === reminderId &&
          (j.status === "pending" || j.status === "deferred")
            ? {
                ...j,
                title: updated.title,
                body: updated.notes,
                category: updated.category,
                updated_at: now,
              }
            : j
        ),
        result: true,
      }));
    }
    if (reactivated && !scheduleChanged && updated.remind_at > now) {
      await enqueueNotificationJob({
        userId,
        reminderId: updated.id,
        category: updated.category,
        title: updated.title,
        body: updated.notes,
        scheduledForUtc: updated.remind_at,
        dedupeKey: `reminder:${updated.id}:${updated.remind_at}:reactivated:${now}`,
        actionUrl: "/reminders",
      });
    }
  }
  return updated;
}

export async function deleteReminder(
  userId: string,
  reminderId: string
): Promise<void> {
  const now = new Date().toISOString();
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const ref = userCollection(db, userId, "reminders").doc(reminderId);
    const snap = await ref.get();
    if (!snap.exists) throw new AppHttpError("Reminder not found", 404);
    await ref.delete();
    const jobsSnap = await db
      .collection("notification_jobs")
      .where("user_id", "==", userId)
      .where("reminder_id", "==", reminderId)
      .get();
    if (!jobsSnap.empty) {
      const batch = db.batch();
      jobsSnap.docs.forEach((doc) =>
        batch.update(doc.ref, { status: "cancelled", updated_at: now })
      );
      await batch.commit();
    }
    return;
  }
  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const removed = mutateHarnessCollection<ReminderRow>(
    "reminders",
    userId,
    (allRows) => {
      const exists = allRows.some(
        (r) => r.id === reminderId && r.user_id === userId
      );
      if (!exists) return { nextRows: allRows, result: false };
      return {
        nextRows: allRows.filter((r) => r.id !== reminderId),
        result: true,
      };
    }
  ) as boolean;
  if (!removed) throw new AppHttpError("Reminder not found", 404);
  mutateHarnessCollection<{
    id: string;
    user_id: string;
    reminder_id?: string | null;
    status: string;
    updated_at: string;
  }>("notification_jobs", userId, (allRows) => ({
    nextRows: allRows.map((j) =>
      j.user_id === userId && j.reminder_id === reminderId
        ? { ...j, status: "cancelled", updated_at: now }
        : j
    ),
    result: true,
  }));
}
