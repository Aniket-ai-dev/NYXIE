import { getLocalDateKey } from "@/lib/date";
import { isFirebaseConfigured, isLocalHarnessAllowed } from "@/lib/env";
import { getAdminDb } from "@/lib/firebase/admin";
import { userCollection } from "@/lib/firebase/firestore";
import {
  computeIsoWeekPeriod,
  parseWeeklyReviewId,
} from "@/lib/reviews/period";
import { AppHttpError, sanitizePlainText } from "@/lib/security/sanitize";
import { listGoalsWithMilestones } from "@/modules/goals/service";
import { listHabitsWithLogs } from "@/modules/habits/service";
import { listTasks } from "@/modules/routine/service";
import {
  getHarnessCollection,
  mutateHarnessCollection,
} from "@/services/database/harness";
import type { ReviewKind, ReviewRow } from "./types";

function computeMonthlyPeriod(reviewId: string, timezone: string) {
  const m = /^monthly_(\d{4})-(\d{2})$/.exec(reviewId);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  const start = `${m[1]}-${m[2]}-01`;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const end = `${m[1]}-${m[2]}-${String(lastDay).padStart(2, "0")}`;
  return {
    reviewId,
    periodStartLocal: start,
    periodEndLocal: end,
    periodTimezone: timezone,
  };
}

export async function computeReviewMetrics(
  userId: string,
  periodStartLocal: string,
  periodEndLocal: string,
  timezone: string
): Promise<ReviewRow["metrics_snapshot"]> {
  const [tasks, { logsByHabit }, { goals }] = await Promise.all([
    listTasks(userId),
    listHabitsWithLogs(userId),
    listGoalsWithMilestones(userId),
  ]);

  let completedTasks = 0;
  let postponedTasks = 0;
  for (const t of tasks) {
    if (t.status === "completed" && t.completed_at) {
      const doneDate = getLocalDateKey(t.completed_at, timezone);
      if (doneDate >= periodStartLocal && doneDate <= periodEndLocal) {
        completedTasks++;
      }
    } else if (t.status === "snoozed") {
      postponedTasks++;
    }
  }

  let habitCheckins = 0;
  for (const logs of Object.values(logsByHabit)) {
    for (const l of logs) {
      if (
        l.completed &&
        l.log_date_local >= periodStartLocal &&
        l.log_date_local <= periodEndLocal
      ) {
        habitCheckins++;
      }
    }
  }

  return {
    completed_tasks: completedTasks,
    postponed_tasks: postponedTasks,
    habit_checkins: habitCheckins,
    active_goals: goals.filter((g) => g.status === "active").length,
  };
}

export async function listReviews(
  userId: string,
  kind?: ReviewKind
): Promise<ReviewRow[]> {
  let rows: ReviewRow[];
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return [];
    const snap = await userCollection(db, userId, "reviews")
      .orderBy("period_start_local", "desc")
      .limit(104)
      .get();
    rows = snap.docs.map((d) => d.data() as ReviewRow);
  } else if (isLocalHarnessAllowed()) {
    rows = getHarnessCollection<ReviewRow>("reviews", userId).sort((a, b) =>
      b.period_start_local.localeCompare(a.period_start_local)
    );
  } else {
    rows = [];
  }
  return kind ? rows.filter((r) => r.kind === kind) : rows;
}

export async function getReviewById(
  userId: string,
  reviewId: string
): Promise<ReviewRow | null> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return null;
    const snap = await userCollection(db, userId, "reviews").doc(reviewId).get();
    return snap.exists ? (snap.data() as ReviewRow) : null;
  }
  if (!isLocalHarnessAllowed()) return null;
  return (
    getHarnessCollection<ReviewRow>("reviews", userId).find(
      (r) => r.id === reviewId
    ) ?? null
  );
}

export async function upsertReview(
  userId: string,
  timezone: string,
  input: {
    id?: string;
    kind: ReviewKind;
    ratings?: Partial<ReviewRow["ratings"]>;
    wins?: string[];
    challenges?: string[];
    reflection_q1?: string;
    reflection_q2?: string;
    reflection_q3?: string;
    next_priorities?: string[];
    mark_completed?: boolean;
  }
): Promise<ReviewRow> {
  const todayLocal = getLocalDateKey(new Date(), timezone);
  const resolvedId =
    input.id ??
    (input.kind === "weekly"
      ? computeIsoWeekPeriod(todayLocal, timezone).reviewId
      : `monthly_${todayLocal.slice(0, 7)}`);

  const parsedPeriod = resolvedId.startsWith("weekly_")
    ? parseWeeklyReviewId(resolvedId, timezone)
    : computeMonthlyPeriod(resolvedId, timezone);
  if (!parsedPeriod) {
    throw new AppHttpError("Invalid review period identifier.", 422, "VALIDATION_ERROR");
  }

  const now = new Date().toISOString();
  const buildRow = async (existing: ReviewRow | null): Promise<ReviewRow> => {
    // Reporting period fields are strictly immutable once created!
    const periodStart = existing?.period_start_local ?? parsedPeriod.periodStartLocal;
    const periodEnd = existing?.period_end_local ?? parsedPeriod.periodEndLocal;
    const periodTz = existing?.period_timezone ?? parsedPeriod.periodTimezone;
    const metrics = await computeReviewMetrics(
      userId,
      periodStart,
      periodEnd,
      periodTz
    );

    return {
      id: resolvedId,
      user_id: userId,
      kind: existing?.kind ?? (resolvedId.startsWith("weekly_") ? "weekly" : "monthly"),
      period_start_local: periodStart,
      period_end_local: periodEnd,
      period_timezone: periodTz,
      metrics_snapshot: metrics,
      ratings: {
        health:
          input.ratings?.health !== undefined
            ? input.ratings.health
            : (existing?.ratings.health ?? null),
        work:
          input.ratings?.work !== undefined
            ? input.ratings.work
            : (existing?.ratings.work ?? null),
        finance:
          input.ratings?.finance !== undefined
            ? input.ratings.finance
            : (existing?.ratings.finance ?? null),
        relationships:
          input.ratings?.relationships !== undefined
            ? input.ratings.relationships
            : (existing?.ratings.relationships ?? null),
        growth:
          input.ratings?.growth !== undefined
            ? input.ratings.growth
            : (existing?.ratings.growth ?? null),
      },
      wins:
        input.wins !== undefined
          ? input.wins.map((w) => sanitizePlainText(w, 200)).filter(Boolean)
          : (existing?.wins ?? []),
      challenges:
        input.challenges !== undefined
          ? input.challenges.map((c) => sanitizePlainText(c, 200)).filter(Boolean)
          : (existing?.challenges ?? []),
      reflection_q1:
        input.reflection_q1 !== undefined
          ? sanitizePlainText(input.reflection_q1, 1000)
          : (existing?.reflection_q1 ?? ""),
      reflection_q2:
        input.reflection_q2 !== undefined
          ? sanitizePlainText(input.reflection_q2, 1000)
          : (existing?.reflection_q2 ?? ""),
      reflection_q3:
        input.reflection_q3 !== undefined
          ? sanitizePlainText(input.reflection_q3, 1000)
          : (existing?.reflection_q3 ?? ""),
      next_priorities:
        input.next_priorities !== undefined
          ? input.next_priorities
              .map((p) => sanitizePlainText(p, 200))
              .filter(Boolean)
              .slice(0, 3)
          : (existing?.next_priorities ?? []),
      completed_at: input.mark_completed ? now : (existing?.completed_at ?? null),
      created_at: existing?.created_at ?? now,
      updated_at: now,
    };
  };

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const ref = userCollection(db, userId, "reviews").doc(resolvedId);
    const existingSnap = await ref.get();
    const existing = existingSnap.exists ? (existingSnap.data() as ReviewRow) : null;
    const next = await buildRow(existing);
    await ref.set(next);
    return next;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const existing = await getReviewById(userId, resolvedId);
  const next = await buildRow(existing);
  mutateHarnessCollection<ReviewRow>("reviews", userId, (rows) => ({
    nextRows: existing
      ? rows.map((r) => (r.user_id === userId && r.id === resolvedId ? next : r))
      : [...rows, next],
    result: next,
  }));
  return next;
}
