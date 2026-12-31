import crypto from "node:crypto";
import { isFirebaseConfigured, isLocalHarnessAllowed } from "@/lib/env";
import { getAdminDb } from "@/lib/firebase/admin";
import { runIdempotentCreate, userCollection } from "@/lib/firebase/firestore";
import { AppHttpError, sanitizePlainText } from "@/lib/security/sanitize";
import {
  getHarnessCollection,
  mutateHarnessCollection,
} from "@/services/database/harness";
import type {
  GoalCategory,
  GoalMilestoneRow,
  GoalRow,
  GoalStatus,
} from "./types";

export async function listGoalsWithMilestones(userId: string): Promise<{
  goals: GoalRow[];
  milestonesByGoal: Record<string, GoalMilestoneRow[]>;
}> {
  let goals: GoalRow[];
  let milestones: GoalMilestoneRow[];

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return { goals: [], milestonesByGoal: {} };
    const [gSnap, mSnap] = await Promise.all([
      userCollection(db, userId, "goals").orderBy("created_at", "desc").get(),
      userCollection(db, userId, "goal_milestones")
        .orderBy("sort_order", "asc")
        .get(),
    ]);
    goals = gSnap.docs.map((d) => d.data() as GoalRow);
    milestones = mSnap.docs.map((d) => d.data() as GoalMilestoneRow);
  } else if (isLocalHarnessAllowed()) {
    goals = getHarnessCollection<GoalRow>("goals", userId).sort((a, b) =>
      b.created_at.localeCompare(a.created_at)
    );
    milestones = getHarnessCollection<GoalMilestoneRow>(
      "goal_milestones",
      userId
    ).sort((a, b) => a.sort_order - b.sort_order);
  } else {
    goals = [];
    milestones = [];
  }

  const milestonesByGoal: Record<string, GoalMilestoneRow[]> = {};
  for (const m of milestones) {
    milestonesByGoal[m.goal_id] = [...(milestonesByGoal[m.goal_id] ?? []), m];
  }
  return { goals, milestonesByGoal };
}

export async function getGoalById(
  userId: string,
  goalId: string
): Promise<GoalRow | null> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return null;
    const snap = await userCollection(db, userId, "goals").doc(goalId).get();
    return snap.exists ? (snap.data() as GoalRow) : null;
  }
  if (!isLocalHarnessAllowed()) return null;
  return (
    getHarnessCollection<GoalRow>("goals", userId).find(
      (g) => g.id === goalId
    ) ?? null
  );
}

export async function getGoalMilestoneById(
  userId: string,
  goalId: string,
  milestoneId: string
): Promise<GoalMilestoneRow | null> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return null;
    const snap = await userCollection(db, userId, "goal_milestones")
      .doc(milestoneId)
      .get();
    if (!snap.exists) return null;
    const row = snap.data() as GoalMilestoneRow;
    return row.goal_id === goalId ? row : null;
  }
  if (!isLocalHarnessAllowed()) return null;
  return (
    getHarnessCollection<GoalMilestoneRow>("goal_milestones", userId).find(
      (m) => m.id === milestoneId && m.goal_id === goalId
    ) ?? null
  );
}

export async function createGoal(
  userId: string,
  input: {
    title: string;
    description: string;
    category: GoalCategory;
    target_value: number;
    current_value: number;
    unit_label: string;
    deadline?: string | null;
  },
  idempotencyKey?: string | null
): Promise<GoalRow> {
  const now = new Date().toISOString();
  const cleanTitle = sanitizePlainText(input.title, 160);
  const cleanDescription = sanitizePlainText(input.description, 1000);
  const cleanUnitLabel = sanitizePlainText(input.unit_label, 30);
  const initialStatus: GoalStatus =
    input.current_value >= input.target_value ? "completed" : "active";

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const { row } = await runIdempotentCreate<GoalRow>(db, {
      userId,
      collectionName: "goals",
      idempotencyKey,
      buildRow: (docId) => ({
        id: docId,
        user_id: userId,
        title: cleanTitle,
        description: cleanDescription,
        category: input.category,
        target_value: input.target_value,
        current_value: input.current_value,
        unit_label: cleanUnitLabel,
        deadline: input.deadline ?? null,
        status: initialStatus,
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      }),
    });
    return row;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  return mutateHarnessCollection<GoalRow>("goals", userId, (rows, userRows) => {
    if (idempotencyKey) {
      const dup = userRows.find((r) => r.idempotency_key === idempotencyKey);
      if (dup) return { nextRows: rows, result: dup };
    }
    const row: GoalRow = {
      id: crypto.randomUUID(),
      user_id: userId,
      title: cleanTitle,
      description: cleanDescription,
      category: input.category,
      target_value: input.target_value,
      current_value: input.current_value,
      unit_label: cleanUnitLabel,
      deadline: input.deadline ?? null,
      status: initialStatus,
      idempotency_key: idempotencyKey ?? null,
      created_at: now,
      updated_at: now,
    };
    return { nextRows: [...rows, row], result: row };
  }) as GoalRow;
}

export async function updateGoalProgress(
  userId: string,
  goalId: string,
  patch: Partial<{
    current_value: number;
    target_value: number;
    status: GoalStatus;
    title: string;
    description: string;
    category: GoalCategory;
    unit_label: string;
    deadline: string | null;
  }>
): Promise<GoalRow> {
  const now = new Date().toISOString();
  const cleanTitle =
    patch.title !== undefined ? sanitizePlainText(patch.title, 160) : undefined;
  const cleanDesc =
    patch.description !== undefined
      ? sanitizePlainText(patch.description, 1000)
      : undefined;
  const cleanUnit =
    patch.unit_label !== undefined
      ? sanitizePlainText(patch.unit_label, 30)
      : undefined;

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const goalRef = userCollection(db, userId, "goals").doc(goalId);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(goalRef);
      if (!snap.exists) {
        throw new AppHttpError("Goal not found", 404, "NOT_FOUND");
      }
      const cur = snap.data() as GoalRow;
      const nextCurrent = patch.current_value ?? cur.current_value;
      const nextTarget = patch.target_value ?? cur.target_value;
      const nextStatus: GoalStatus =
        patch.status ??
        (nextCurrent >= nextTarget
          ? "completed"
          : cur.status === "completed"
            ? "active"
            : cur.status);
      const updated: GoalRow = {
        ...cur,
        ...(cleanTitle !== undefined ? { title: cleanTitle } : {}),
        ...(cleanDesc !== undefined ? { description: cleanDesc } : {}),
        ...(patch.category !== undefined ? { category: patch.category } : {}),
        ...(cleanUnit !== undefined ? { unit_label: cleanUnit } : {}),
        ...(patch.deadline !== undefined ? { deadline: patch.deadline } : {}),
        current_value: nextCurrent,
        target_value: nextTarget,
        status: nextStatus,
        updated_at: now,
      };
      tx.set(goalRef, updated);
      return updated;
    });
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const updated = mutateHarnessCollection<GoalRow>("goals", userId, (rows) => {
    let found: GoalRow | null = null;
    const nextRows = rows.map((g) => {
      if (g.id === goalId && g.user_id === userId) {
        const nextCurrent = patch.current_value ?? g.current_value;
        const nextTarget = patch.target_value ?? g.target_value;
        const nextStatus: GoalStatus =
          patch.status ??
          (nextCurrent >= nextTarget
            ? "completed"
            : g.status === "completed"
              ? "active"
              : g.status);
        found = {
          ...g,
          ...(cleanTitle !== undefined ? { title: cleanTitle } : {}),
          ...(cleanDesc !== undefined ? { description: cleanDesc } : {}),
          ...(patch.category !== undefined ? { category: patch.category } : {}),
          ...(cleanUnit !== undefined ? { unit_label: cleanUnit } : {}),
          ...(patch.deadline !== undefined ? { deadline: patch.deadline } : {}),
          current_value: nextCurrent,
          target_value: nextTarget,
          status: nextStatus,
          updated_at: now,
        };
        return found;
      }
      return g;
    });
    return { nextRows, result: found };
  }) as GoalRow | null;
  if (!updated) throw new AppHttpError("Goal not found", 404, "NOT_FOUND");
  return updated;
}

export async function addGoalMilestone(
  userId: string,
  goalId: string,
  input: { title: string; target_value: number; sort_order: number },
  idempotencyKey?: string | null
): Promise<GoalMilestoneRow> {
  const now = new Date().toISOString();
  const cleanTitle = sanitizePlainText(input.title, 160);

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const goalSnap = await userCollection(db, userId, "goals").doc(goalId).get();
    if (!goalSnap.exists) {
      throw new AppHttpError("Goal not found", 404, "NOT_FOUND");
    }

    const { row } = await runIdempotentCreate<GoalMilestoneRow>(db, {
      userId,
      collectionName: "goal_milestones",
      idempotencyKey,
      buildRow: (docId) => ({
        id: docId,
        user_id: userId,
        goal_id: goalId,
        title: cleanTitle,
        target_value: input.target_value,
        is_completed: false,
        completed_at: null,
        sort_order: input.sort_order,
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      }),
    });
    return row;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const ownsGoal = getHarnessCollection<GoalRow>("goals", userId).some(
    (g) => g.id === goalId
  );
  if (!ownsGoal) throw new AppHttpError("Goal not found", 404, "NOT_FOUND");

  return mutateHarnessCollection<GoalMilestoneRow>(
    "goal_milestones",
    userId,
    (rows, userRows) => {
      if (idempotencyKey) {
        const dup = userRows.find((r) => r.idempotency_key === idempotencyKey);
        if (dup) return { nextRows: rows, result: dup };
      }
      const row: GoalMilestoneRow = {
        id: crypto.randomUUID(),
        user_id: userId,
        goal_id: goalId,
        title: cleanTitle,
        target_value: input.target_value,
        is_completed: false,
        completed_at: null,
        sort_order: input.sort_order,
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      };
      return { nextRows: [...rows, row], result: row };
    }
  ) as GoalMilestoneRow;
}

export async function toggleGoalMilestone(
  userId: string,
  goalId: string,
  milestoneId: string,
  isCompleted: boolean
): Promise<GoalMilestoneRow> {
  const now = new Date().toISOString();
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const ref = userCollection(db, userId, "goal_milestones").doc(milestoneId);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) {
        throw new AppHttpError("Milestone not found", 404, "NOT_FOUND");
      }
      const cur = snap.data() as GoalMilestoneRow;
      if (cur.goal_id !== goalId) {
        throw new AppHttpError("Milestone not found", 404, "NOT_FOUND");
      }
      const updated: GoalMilestoneRow = {
        ...cur,
        is_completed: isCompleted,
        completed_at: isCompleted ? now : null,
        updated_at: now,
      };
      tx.set(ref, updated);
      return updated;
    });
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const updated = mutateHarnessCollection<GoalMilestoneRow>(
    "goal_milestones",
    userId,
    (rows) => {
      let found: GoalMilestoneRow | null = null;
      const nextRows = rows.map((m) => {
        if (
          m.id === milestoneId &&
          m.goal_id === goalId &&
          m.user_id === userId
        ) {
          found = {
            ...m,
            is_completed: isCompleted,
            completed_at: isCompleted ? now : null,
            updated_at: now,
          };
          return found;
        }
        return m;
      });
      return { nextRows, result: found };
    }
  ) as GoalMilestoneRow | null;
  if (!updated) throw new AppHttpError("Milestone not found", 404);
  return updated;
}

export async function deleteGoal(userId: string, goalId: string): Promise<void> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const goalRef = userCollection(db, userId, "goals").doc(goalId);
    const goalSnap = await goalRef.get();
    if (!goalSnap.exists) {
      throw new AppHttpError("Goal not found", 404, "NOT_FOUND");
    }

    const milestonesSnap = await userCollection(db, userId, "goal_milestones")
      .where("goal_id", "==", goalId)
      .get();

    const refs = [goalRef, ...milestonesSnap.docs.map((d) => d.ref)];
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
  const removed = mutateHarnessCollection<GoalRow>("goals", userId, (rows) => {
    const exists = rows.some((g) => g.id === goalId && g.user_id === userId);
    if (!exists) return { nextRows: rows, result: false };
    return { nextRows: rows.filter((g) => g.id !== goalId), result: true };
  }) as boolean;
  if (!removed) throw new AppHttpError("Goal not found", 404, "NOT_FOUND");
  mutateHarnessCollection<GoalMilestoneRow>(
    "goal_milestones",
    userId,
    (rows) => ({
      nextRows: rows.filter(
        (m) => !(m.goal_id === goalId && m.user_id === userId)
      ),
      result: true,
    })
  );
}

export async function deleteGoalMilestone(
  userId: string,
  goalId: string,
  milestoneId: string
): Promise<void> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const ref = userCollection(db, userId, "goal_milestones").doc(milestoneId);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new AppHttpError("Milestone not found", 404, "NOT_FOUND");
    }
    const cur = snap.data() as GoalMilestoneRow;
    if (cur.goal_id !== goalId) {
      throw new AppHttpError("Milestone not found", 404, "NOT_FOUND");
    }
    await ref.delete();
    return;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const removed = mutateHarnessCollection<GoalMilestoneRow>(
    "goal_milestones",
    userId,
    (rows) => {
      const exists = rows.some(
        (m) =>
          m.id === milestoneId && m.goal_id === goalId && m.user_id === userId
      );
      if (!exists) return { nextRows: rows, result: false };
      return {
        nextRows: rows.filter(
          (m) =>
            !(
              m.id === milestoneId &&
              m.goal_id === goalId &&
              m.user_id === userId
            )
        ),
        result: true,
      };
    }
  ) as boolean;
  if (!removed) throw new AppHttpError("Milestone not found", 404, "NOT_FOUND");
}
