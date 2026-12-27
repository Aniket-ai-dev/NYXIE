import crypto from "node:crypto";
import { addDays, format, parseISO } from "date-fns";
import { APP_CONFIG } from "@/lib/config";
import {
  getLocalDateKey,
  getLocalTimeKey,
  localDateTimeToUtcIso,
  resolveTimezone,
} from "@/lib/date";
import { isFirebaseConfigured, isLocalHarnessAllowed } from "@/lib/env";
import { getAdminDb } from "@/lib/firebase/admin";
import {
  hashIdempotencyKey,
  userCollection,
  userMetaDoc,
} from "@/lib/firebase/firestore";
import { AppHttpError, sanitizePlainText } from "@/lib/security/sanitize";
import type { ReminderCategory } from "@/modules/routine/types";
import {
  getHarnessCollection,
  loadHarnessState,
  mutateHarnessCollection,
} from "@/services/database/harness";
import { sendWebPushNotification } from "./push";
import type {
  NotificationHistoryRow,
  NotificationJobRow,
  NotificationPreferencesRow,
  PushSubscriptionRow,
} from "./types";

const DEFAULT_CATEGORY_SETTINGS: Record<ReminderCategory, boolean> = {
  routine: true,
  task: true,
  deadline: true,
  bill: true,
  budget_alert: true,
  grocery: true,
  meal: true,
  water: true,
  habit: true,
  goal: true,
  ai_insight: false,
  daily_summary: true,
};

export function createDefaultNotificationPreferences(
  userId: string,
  timezone = APP_CONFIG.defaultTimezone
): NotificationPreferencesRow {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    user_id: userId,
    push_enabled: false,
    in_app_enabled: true,
    quiet_hours_enabled: true,
    quiet_start_local: "22:30",
    quiet_end_local: "07:00",
    timezone: resolveTimezone(timezone),
    daily_summary_enabled: true,
    daily_summary_time_local: "08:00",
    category_settings: { ...DEFAULT_CATEGORY_SETTINGS },
    created_at: now,
    updated_at: now,
  };
}

export function isLocalTimeInQuietWindow(
  localTimeHHMM: string,
  quietStartHHMM: string,
  quietEndHHMM: string
): boolean {
  if (quietStartHHMM === quietEndHHMM) return false;
  if (quietStartHHMM < quietEndHHMM) {
    return localTimeHHMM >= quietStartHHMM && localTimeHHMM < quietEndHHMM;
  }
  return localTimeHHMM >= quietStartHHMM || localTimeHHMM < quietEndHHMM;
}

export function computeNextQuietExitUtc(
  referenceUtc: Date,
  prefs: Pick<
    NotificationPreferencesRow,
    "quiet_hours_enabled" | "quiet_start_local" | "quiet_end_local" | "timezone"
  >
): string | null {
  if (!prefs.quiet_hours_enabled) return null;
  const tz = resolveTimezone(prefs.timezone);
  const localDate = getLocalDateKey(referenceUtc, tz);
  const localTime = getLocalTimeKey(referenceUtc, tz);

  if (
    !isLocalTimeInQuietWindow(
      localTime,
      prefs.quiet_start_local,
      prefs.quiet_end_local
    )
  ) {
    return null;
  }

  if (
    prefs.quiet_start_local < prefs.quiet_end_local ||
    localTime < prefs.quiet_end_local
  ) {
    return localDateTimeToUtcIso(localDate, prefs.quiet_end_local, tz);
  }

  const tomorrowLocal = format(addDays(parseISO(localDate), 1), "yyyy-MM-dd");
  return localDateTimeToUtcIso(tomorrowLocal, prefs.quiet_end_local, tz);
}

// ============================================================================
// Preferences & Push Subscriptions
// ============================================================================

export async function getNotificationPreferences(
  userId: string
): Promise<NotificationPreferencesRow> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const ref = userMetaDoc(db, userId, "notification_preferences");
    const snap = await ref.get();
    if (snap.exists) return snap.data() as NotificationPreferencesRow;

    const prefSnap = await userMetaDoc(db, userId, "preferences").get();
    const userTimezone = prefSnap.exists
      ? ((prefSnap.data() as { timezone?: string }).timezone ??
        APP_CONFIG.defaultTimezone)
      : APP_CONFIG.defaultTimezone;

    const fallback = createDefaultNotificationPreferences(userId, userTimezone);
    await ref.set(fallback);
    return fallback;
  }

  if (!isLocalHarnessAllowed()) {
    return createDefaultNotificationPreferences(userId);
  }

  const existing = getHarnessCollection<NotificationPreferencesRow>(
    "notification_preferences",
    userId
  )[0];
  if (existing) return existing;

  const userPrefs = loadHarnessState().user_preferences.find(
    (p) => p.user_id === userId
  );
  const userTimezone = userPrefs?.timezone ?? APP_CONFIG.defaultTimezone;

  return mutateHarnessCollection<NotificationPreferencesRow>(
    "notification_preferences",
    userId,
    (allRows) => {
      const row = createDefaultNotificationPreferences(userId, userTimezone);
      return { nextRows: [...allRows, row], result: row };
    }
  ) as NotificationPreferencesRow;
}

export async function saveNotificationPreferences(
  userId: string,
  input: Omit<
    NotificationPreferencesRow,
    "id" | "user_id" | "created_at" | "updated_at"
  >
): Promise<NotificationPreferencesRow> {
  const now = new Date().toISOString();

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const ref = userMetaDoc(db, userId, "notification_preferences");
    const snap = await ref.get();
    const existing = snap.exists
      ? (snap.data() as NotificationPreferencesRow)
      : null;
    const next: NotificationPreferencesRow = {
      id: existing?.id ?? userId,
      user_id: userId,
      ...input,
      created_at: existing?.created_at ?? now,
      updated_at: now,
    };
    await ref.set(next);
    return next;
  }

  if (!isLocalHarnessAllowed()) {
    throw new AppHttpError("Database unavailable", 503);
  }

  return mutateHarnessCollection<NotificationPreferencesRow>(
    "notification_preferences",
    userId,
    (allRows, userRows) => {
      const current = userRows[0];
      const next: NotificationPreferencesRow = {
        id: current?.id ?? crypto.randomUUID(),
        user_id: userId,
        ...input,
        created_at: current?.created_at ?? now,
        updated_at: now,
      };
      const filtered = allRows.filter((r) => r.user_id !== userId);
      return { nextRows: [...filtered, next], result: next };
    }
  ) as NotificationPreferencesRow;
}

export async function registerPushSubscription(
  userId: string,
  input: { endpoint: string; p256dh: string; auth: string; userAgent?: string }
): Promise<PushSubscriptionRow> {
  const now = new Date().toISOString();
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const docId = hashIdempotencyKey(input.endpoint);
    const ref = userCollection(db, userId, "push_subscriptions").doc(docId);
    const snap = await ref.get();
    const next: PushSubscriptionRow = {
      id: docId,
      user_id: userId,
      endpoint: input.endpoint,
      p256dh: input.p256dh,
      auth: input.auth,
      user_agent: sanitizePlainText(input.userAgent ?? "", 300),
      is_active: true,
      created_at: snap.exists
        ? ((snap.data() as PushSubscriptionRow).created_at ?? now)
        : now,
      updated_at: now,
    };
    await ref.set(next);
    return next;
  }

  if (!isLocalHarnessAllowed()) {
    throw new AppHttpError("Database unavailable", 503);
  }

  return mutateHarnessCollection<PushSubscriptionRow>(
    "push_subscriptions",
    userId,
    (allRows) => {
      const existing = allRows.find(
        (s) => s.user_id === userId && s.endpoint === input.endpoint
      );
      const next: PushSubscriptionRow = {
        id: existing?.id ?? crypto.randomUUID(),
        user_id: userId,
        endpoint: input.endpoint,
        p256dh: input.p256dh,
        auth: input.auth,
        user_agent: sanitizePlainText(input.userAgent ?? "", 300),
        is_active: true,
        created_at: existing?.created_at ?? now,
        updated_at: now,
      };
      return {
        nextRows: [
          ...allRows.filter(
            (s) => !(s.user_id === userId && s.endpoint === input.endpoint)
          ),
          next,
        ],
        result: next,
      };
    }
  ) as PushSubscriptionRow;
}

export async function listPushSubscriptions(
  userId: string
): Promise<PushSubscriptionRow[]> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return [];
    const snap = await userCollection(db, userId, "push_subscriptions")
      .where("is_active", "==", true)
      .get();
    return snap.docs.map((d) => d.data()) as PushSubscriptionRow[];
  }
  if (!isLocalHarnessAllowed()) return [];
  return getHarnessCollection<PushSubscriptionRow>(
    "push_subscriptions",
    userId
  ).filter((s) => s.is_active);
}

// ============================================================================
// Notification Jobs, Dispatch & Deduplication
// ============================================================================

export async function enqueueNotificationJob(input: {
  userId: string;
  reminderId?: string | null;
  category: ReminderCategory;
  title: string;
  body?: string;
  scheduledForUtc: string;
  dedupeKey: string;
  actionUrl?: string;
}): Promise<{ job: NotificationJobRow; deduplicated: boolean }> {
  const now = new Date().toISOString();
  const cleanTitle = sanitizePlainText(input.title, 160);
  const cleanBody = sanitizePlainText(input.body ?? "", 500);

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const jobId = hashIdempotencyKey(`${input.userId}:${input.dedupeKey}`);
    const jobRef = db.collection("notification_jobs").doc(jobId);

    return db.runTransaction(async (tx) => {
      const snap = await tx.get(jobRef);
      if (snap.exists) {
        return { job: snap.data() as NotificationJobRow, deduplicated: true };
      }
      const row: NotificationJobRow = {
        id: jobId,
        user_id: input.userId,
        reminder_id: input.reminderId ?? null,
        category: input.category,
        title: cleanTitle,
        body: cleanBody,
        payload: { actionUrl: input.actionUrl ?? "/notifications" },
        scheduled_for: input.scheduledForUtc,
        status: "pending",
        dedupe_key: input.dedupeKey,
        attempts: 0,
        last_error: null,
        created_at: now,
        updated_at: now,
      };
      tx.set(jobRef, row);
      return { job: row, deduplicated: false };
    });
  }

  if (!isLocalHarnessAllowed()) {
    throw new AppHttpError("Database unavailable", 503);
  }

  return mutateHarnessCollection<NotificationJobRow>(
    "notification_jobs",
    input.userId,
    (allRows, userRows) => {
      const dup = userRows.find((r) => r.dedupe_key === input.dedupeKey);
      if (dup) return { nextRows: allRows, result: { job: dup, deduplicated: true } };

      const row: NotificationJobRow = {
        id: crypto.randomUUID(),
        user_id: input.userId,
        reminder_id: input.reminderId ?? null,
        category: input.category,
        title: cleanTitle,
        body: cleanBody,
        payload: { actionUrl: input.actionUrl ?? "/notifications" },
        scheduled_for: input.scheduledForUtc,
        status: "pending",
        dedupe_key: input.dedupeKey,
        attempts: 0,
        last_error: null,
        created_at: now,
        updated_at: now,
      };
      return {
        nextRows: [...allRows, row],
        result: { job: row, deduplicated: false },
      };
    }
  ) as { job: NotificationJobRow; deduplicated: boolean };
}

export async function dispatchDueNotificationJobs(
  now: Date = new Date()
): Promise<{
  processed: number;
  sentCount: number;
  deferredCount: number;
  skippedCount: number;
}> {
  const nowIso = now.toISOString();

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);

    const [pendingSnap, deferredSnap] = await Promise.all([
      db
        .collection("notification_jobs")
        .where("status", "==", "pending")
        .where("scheduled_for", "<=", nowIso)
        .limit(50)
        .get(),
      db
        .collection("notification_jobs")
        .where("status", "==", "deferred")
        .where("scheduled_for", "<=", nowIso)
        .limit(50)
        .get(),
    ]);

    const jobDocs = [...pendingSnap.docs, ...deferredSnap.docs];
    let sentCount = 0;
    let deferredCount = 0;
    let skippedCount = 0;

    for (const jobDoc of jobDocs) {
      const job = jobDoc.data() as NotificationJobRow;
      const prefs = await getNotificationPreferences(job.user_id);

      if (prefs.category_settings?.[job.category] === false) {
        await jobDoc.ref.update({ status: "cancelled", updated_at: nowIso });
        skippedCount++;
        continue;
      }

      const quietExitUtc = computeNextQuietExitUtc(now, prefs);
      if (quietExitUtc) {
        await jobDoc.ref.update({
          status: "deferred",
          scheduled_for: quietExitUtc,
          updated_at: nowIso,
        });
        deferredCount++;
        continue;
      }

      if (prefs.in_app_enabled) {
        const historyId = hashIdempotencyKey(job.dedupe_key);
        const histRef = userCollection(
          db,
          job.user_id,
          "notification_history"
        ).doc(historyId);
        await db.runTransaction(async (tx) => {
          const histSnap = await tx.get(histRef);
          if (!histSnap.exists) {
            const historyRow: NotificationHistoryRow = {
              id: historyId,
              user_id: job.user_id,
              job_id: job.id,
              category: job.category,
              title: job.title,
              body: job.body,
              action_url:
                (job.payload?.actionUrl as string | undefined) ??
                "/notifications",
              is_read: false,
              read_at: null,
              snoozed_until: null,
              dismissed_at: null,
              dedupe_key: job.dedupe_key,
              created_at: nowIso,
            };
            tx.set(histRef, historyRow);
          }
        });
      }

      if (prefs.push_enabled) {
        const subs = await listPushSubscriptions(job.user_id);
        for (const sub of subs) {
          const pushResult = await sendWebPushNotification(sub, {
            title: job.title,
            body: job.body,
            url:
              (job.payload?.actionUrl as string | undefined) ??
              "/notifications",
            tag: job.dedupe_key,
          });
          if (pushResult.gone) {
            await userCollection(db, job.user_id, "push_subscriptions")
              .doc(sub.id)
              .update({ is_active: false, updated_at: nowIso });
          }
        }
      }

      await jobDoc.ref.update({
        status: "sent",
        attempts: job.attempts + 1,
        updated_at: nowIso,
      });
      sentCount++;
    }

    return {
      processed: jobDocs.length,
      sentCount,
      deferredCount,
      skippedCount,
    };
  }

  if (!isLocalHarnessAllowed()) {
    return { processed: 0, sentCount: 0, deferredCount: 0, skippedCount: 0 };
  }

  const state = loadHarnessState();
  const allJobs = (state.collections.notification_jobs ??
    []) as unknown as NotificationJobRow[];
  const dueJobs = allJobs.filter(
    (j) =>
      (j.status === "pending" || j.status === "deferred") &&
      j.scheduled_for <= nowIso
  );

  let sentCount = 0;
  let deferredCount = 0;
  let skippedCount = 0;

  for (const job of dueJobs) {
    const prefs = await getNotificationPreferences(job.user_id);

    if (prefs.category_settings?.[job.category] === false) {
      mutateHarnessCollection<NotificationJobRow>(
        "notification_jobs",
        job.user_id,
        (rows) => ({
          nextRows: rows.map((r) =>
            r.id === job.id ? { ...r, status: "cancelled", updated_at: nowIso } : r
          ),
          result: true,
        })
      );
      skippedCount++;
      continue;
    }

    const quietExitUtc = computeNextQuietExitUtc(now, prefs);
    if (quietExitUtc) {
      mutateHarnessCollection<NotificationJobRow>(
        "notification_jobs",
        job.user_id,
        (rows) => ({
          nextRows: rows.map((r) =>
            r.id === job.id
              ? {
                  ...r,
                  status: "deferred",
                  scheduled_for: quietExitUtc,
                  updated_at: nowIso,
                }
              : r
          ),
          result: true,
        })
      );
      deferredCount++;
      continue;
    }

    if (prefs.in_app_enabled) {
      mutateHarnessCollection<NotificationHistoryRow>(
        "notification_history",
        job.user_id,
        (rows, userRows) => {
          const dup = userRows.some((h) => h.dedupe_key === job.dedupe_key);
          if (dup) return { nextRows: rows, result: false };
          const historyRow: NotificationHistoryRow = {
            id: crypto.randomUUID(),
            user_id: job.user_id,
            job_id: job.id,
            category: job.category,
            title: job.title,
            body: job.body,
            action_url:
              (job.payload?.actionUrl as string | undefined) ?? "/notifications",
            is_read: false,
            read_at: null,
            snoozed_until: null,
            dismissed_at: null,
            dedupe_key: job.dedupe_key,
            created_at: nowIso,
          };
          return { nextRows: [...rows, historyRow], result: true };
        }
      );
    }

    mutateHarnessCollection<NotificationJobRow>(
      "notification_jobs",
      job.user_id,
      (rows) => ({
        nextRows: rows.map((r) =>
          r.id === job.id
            ? {
                ...r,
                status: "sent",
                attempts: r.attempts + 1,
                updated_at: nowIso,
              }
            : r
        ),
        result: true,
      })
    );
    sentCount++;
  }

  return {
    processed: dueJobs.length,
    sentCount,
    deferredCount,
    skippedCount,
  };
}

// ============================================================================
// In-App Notification Inbox Operations
// ============================================================================

export async function listNotificationHistory(
  userId: string
): Promise<NotificationHistoryRow[]> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const snap = await userCollection(db, userId, "notification_history")
      .orderBy("created_at", "desc")
      .limit(200)
      .get();
    return (snap.docs.map((d) => d.data()) as NotificationHistoryRow[])
      .filter((n) => !n.dismissed_at)
      .slice(0, 100);
  }
  if (!isLocalHarnessAllowed()) return [];
  return getHarnessCollection<NotificationHistoryRow>(
    "notification_history",
    userId
  )
    .filter((n) => !n.dismissed_at)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function getUnreadNotificationCount(
  userId: string
): Promise<number> {
  const items = await listNotificationHistory(userId);
  return items.filter((n) => !n.is_read).length;
}

export async function updateNotificationHistoryItem(
  userId: string,
  notificationId: string,
  action: "mark_read" | "mark_unread" | "dismiss" | "snooze",
  snoozeMinutes = 30
): Promise<NotificationHistoryRow> {
  const now = new Date();
  const nowIso = now.toISOString();

  const patch: Partial<NotificationHistoryRow> =
    action === "mark_read"
      ? { is_read: true, read_at: nowIso }
      : action === "mark_unread"
        ? { is_read: false, read_at: null }
        : action === "dismiss"
          ? { is_read: true, read_at: nowIso, dismissed_at: nowIso }
          : {
              is_read: true,
              read_at: nowIso,
              snoozed_until: new Date(
                now.getTime() + snoozeMinutes * 60_000
              ).toISOString(),
            };

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const ref = userCollection(db, userId, "notification_history").doc(
      notificationId
    );
    const snap = await ref.get();
    if (!snap.exists) {
      throw new AppHttpError("Notification not found", 404, "NOT_FOUND");
    }
    const next: NotificationHistoryRow = {
      ...(snap.data() as NotificationHistoryRow),
      ...patch,
    };
    await ref.set(next);
    if (action === "snooze" && next.snoozed_until) {
      await enqueueNotificationJob({
        userId,
        category: next.category,
        title: `Snoozed: ${next.title}`,
        body: next.body,
        scheduledForUtc: next.snoozed_until,
        dedupeKey: `snooze:${next.id}:${next.snoozed_until}`,
        actionUrl: next.action_url,
      });
    }
    return next;
  }

  if (!isLocalHarnessAllowed()) {
    throw new AppHttpError("Database unavailable", 503);
  }

  const updated = mutateHarnessCollection<NotificationHistoryRow>(
    "notification_history",
    userId,
    (allRows) => {
      let found: NotificationHistoryRow | null = null;
      const nextRows = allRows.map((n) => {
        if (n.id === notificationId && n.user_id === userId) {
          found = { ...n, ...patch };
          return found;
        }
        return n;
      });
      return { nextRows, result: found };
    }
  ) as NotificationHistoryRow | null;

  if (!updated) {
    throw new AppHttpError("Notification not found", 404, "NOT_FOUND");
  }

  if (action === "snooze" && updated.snoozed_until) {
    await enqueueNotificationJob({
      userId,
      category: updated.category,
      title: `Snoozed: ${updated.title}`,
      body: updated.body,
      scheduledForUtc: updated.snoozed_until,
      dedupeKey: `snooze:${updated.id}:${updated.snoozed_until}`,
      actionUrl: updated.action_url,
    });
  }

  return updated;
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  const nowIso = new Date().toISOString();
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return;
    const snap = await userCollection(db, userId, "notification_history")
      .where("is_read", "==", false)
      .get();
    if (snap.empty) return;
    const batch = db.batch();
    snap.docs.forEach((doc) =>
      batch.update(doc.ref, { is_read: true, read_at: nowIso })
    );
    await batch.commit();
    return;
  }
  if (!isLocalHarnessAllowed()) return;
  mutateHarnessCollection<NotificationHistoryRow>(
    "notification_history",
    userId,
    (allRows) => ({
      nextRows: allRows.map((n) =>
        n.user_id === userId && !n.is_read
          ? { ...n, is_read: true, read_at: nowIso }
          : n
      ),
      result: true,
    })
  );
}
