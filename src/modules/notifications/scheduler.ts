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
  mutateHarnessState,
} from "@/services/database/harness";
import {
  getEndpointHost,
  getVapidStatus,
  sendWebPushNotification,
  type VapidIssueCode,
  type WebPushSendResult,
} from "./push";
import type {
  MaskedPushSubscription,
  NotificationHistoryRow,
  NotificationJobRow,
  NotificationPreferencesRow,
  PushSubscriptionRow,
} from "./types";

const MAX_PUSH_ATTEMPTS = 3;
const PUSH_RETRY_DELAY_MS = 5 * 60_000;
const NON_RETRYABLE_PUSH_CODES = new Set([
  "VAPID_NOT_CONFIGURED",
  "VAPID_KEY_MISMATCH",
  "VAPID_AUTH_REJECTED",
  "INVALID_SUBSCRIPTION",
]);

export function hashEndpoint(endpoint: string): string {
  return hashIdempotencyKey(endpoint);
}

export function maskPushSubscription(
  sub: PushSubscriptionRow
): MaskedPushSubscription {
  return {
    id: sub.id,
    endpoint_hash: hashEndpoint(sub.endpoint),
    endpoint_host: getEndpointHost(sub.endpoint),
    user_agent: sub.user_agent,
    is_active: sub.is_active,
    created_at: sub.created_at,
    updated_at: sub.updated_at,
  };
}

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
  input: { endpoint: string; p256dh: string; auth: string; userAgent?: string },
  options?: { enablePushPreference?: boolean }
): Promise<PushSubscriptionRow> {
  const now = new Date().toISOString();
  const docId = hashEndpoint(input.endpoint);
  let saved: PushSubscriptionRow;

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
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
    saved = next;
  } else if (!isLocalHarnessAllowed()) {
    throw new AppHttpError("Database unavailable", 503);
  } else {
    saved = mutateHarnessCollection<PushSubscriptionRow>(
      "push_subscriptions",
      userId,
      (allRows) => {
        const existing = allRows.find(
          (s) => s.user_id === userId && s.endpoint === input.endpoint
        );
        const next: PushSubscriptionRow = {
          id: existing?.id ?? docId,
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

  if (options?.enablePushPreference) {
    const prefs = await getNotificationPreferences(userId);
    if (!prefs.push_enabled) {
      await saveNotificationPreferences(userId, {
        push_enabled: true,
        in_app_enabled: prefs.in_app_enabled,
        quiet_hours_enabled: prefs.quiet_hours_enabled,
        quiet_start_local: prefs.quiet_start_local,
        quiet_end_local: prefs.quiet_end_local,
        timezone: prefs.timezone,
        daily_summary_enabled: prefs.daily_summary_enabled,
        daily_summary_time_local: prefs.daily_summary_time_local,
        category_settings: prefs.category_settings,
      });
    }
  }

  return saved;
}

export async function deactivatePushSubscription(
  userId: string,
  endpoint: string
): Promise<boolean> {
  const now = new Date().toISOString();
  const docId = hashEndpoint(endpoint);

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const ref = userCollection(db, userId, "push_subscriptions").doc(docId);
    const snap = await ref.get();
    if (!snap.exists) return false;
    const data = snap.data() as PushSubscriptionRow;
    if (!data.is_active) return false;
    await ref.update({ is_active: false, updated_at: now });
    return true;
  }

  if (!isLocalHarnessAllowed()) {
    throw new AppHttpError("Database unavailable", 503);
  }

  return mutateHarnessCollection<PushSubscriptionRow>(
    "push_subscriptions",
    userId,
    (allRows) => {
      let changed = false;
      const nextRows = allRows.map((s) => {
        if (s.user_id === userId && s.endpoint === endpoint && s.is_active) {
          changed = true;
          return { ...s, is_active: false, updated_at: now };
        }
        return s;
      });
      return { nextRows, result: changed };
    }
  ) as boolean;
}

async function markSubscriptionInactiveById(
  userId: string,
  subId: string,
  nowIso: string
): Promise<void> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return;
    await userCollection(db, userId, "push_subscriptions")
      .doc(subId)
      .update({ is_active: false, updated_at: nowIso });
    return;
  }
  if (!isLocalHarnessAllowed()) return;
  mutateHarnessCollection<PushSubscriptionRow>(
    "push_subscriptions",
    userId,
    (allRows) => ({
      nextRows: allRows.map((s) =>
        s.user_id === userId && s.id === subId
          ? { ...s, is_active: false, updated_at: nowIso }
          : s
      ),
      result: true,
    })
  );
}

export interface TestPushOutcome {
  ok: boolean;
  reason:
    | "VAPID_NOT_CONFIGURED"
    | "VAPID_KEY_MISMATCH"
    | "NO_ACTIVE_SUBSCRIPTION"
    | "PUSH_FAILED"
    | null;
  issue: VapidIssueCode | null;
  attempted: number;
  deliveredCount: number;
  expiredCount: number;
  failedCount: number;
  results: WebPushSendResult[];
}

export async function sendTestPushToUser(
  userId: string,
  input?: { title?: string; body?: string; url?: string; endpoint?: string }
): Promise<TestPushOutcome> {
  const vapid = getVapidStatus();
  if (!vapid.configured) {
    return {
      ok: false,
      reason: "VAPID_NOT_CONFIGURED",
      issue: vapid.issue,
      attempted: 0,
      deliveredCount: 0,
      expiredCount: 0,
      failedCount: 0,
      results: [],
    };
  }
  if (!vapid.keyPairValid) {
    return {
      ok: false,
      reason: "VAPID_KEY_MISMATCH",
      issue: vapid.issue,
      attempted: 0,
      deliveredCount: 0,
      expiredCount: 0,
      failedCount: 0,
      results: [],
    };
  }

  const allActive = await listPushSubscriptions(userId);
  const targets = input?.endpoint
    ? allActive.filter((s) => s.endpoint === input.endpoint)
    : allActive;

  if (targets.length === 0) {
    return {
      ok: false,
      reason: "NO_ACTIVE_SUBSCRIPTION",
      issue: null,
      attempted: 0,
      deliveredCount: 0,
      expiredCount: 0,
      failedCount: 0,
      results: [],
    };
  }

  const nowIso = new Date().toISOString();
  const title = sanitizePlainText(input?.title ?? "NYXIE Test Notification", 120);
  const body = sanitizePlainText(
    input?.body ??
      "Web Push is connected on this device. Tapping opens NYXIE notifications.",
    300
  );
  const url = input?.url ?? "/notifications";
  const tag = `nyxie-test-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;

  const results: WebPushSendResult[] = [];
  let deliveredCount = 0;
  let expiredCount = 0;
  let failedCount = 0;

  for (const sub of targets) {
    const res = await sendWebPushNotification(
      sub,
      { title, body, url, tag },
      { urgency: "high", ttl: 300 }
    );
    results.push(res);
    if (res.delivered) {
      deliveredCount++;
    } else if (res.gone) {
      expiredCount++;
      await markSubscriptionInactiveById(userId, sub.id, nowIso);
    } else {
      failedCount++;
    }
  }

  return {
    ok: deliveredCount > 0,
    reason: deliveredCount > 0 ? null : "PUSH_FAILED",
    issue: null,
    attempted: targets.length,
    deliveredCount,
    expiredCount,
    failedCount,
    results,
  };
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

interface PushDispatchOutcome {
  delivered: number;
  expired: number;
  failed: number;
  noActiveSubs: boolean;
  shouldRetry: boolean;
  lastError: string | null;
}

async function deliverJobToUserPushSubscriptions(
  job: NotificationJobRow,
  nowIso: string
): Promise<PushDispatchOutcome> {
  const subs = await listPushSubscriptions(job.user_id);
  if (subs.length === 0) {
    console.warn("[notifications] push_enabled=true but no active subscriptions", {
      jobId: job.id,
      userIdHash: hashIdempotencyKey(job.user_id).slice(0, 12),
    });
    return {
      delivered: 0,
      expired: 0,
      failed: 0,
      noActiveSubs: true,
      shouldRetry: false,
      lastError: "NO_ACTIVE_SUBSCRIPTIONS",
    };
  }

  const actionUrl =
    (job.payload?.actionUrl as string | undefined) ?? "/notifications";
  let delivered = 0;
  let expired = 0;
  let failed = 0;
  let anyRetryableFailure = false;
  let lastError: string | null = null;

  for (const sub of subs) {
    const pushResult = await sendWebPushNotification(sub, {
      title: job.title,
      body: job.body,
      url: actionUrl,
      tag: job.dedupe_key,
    });
    if (pushResult.delivered) {
      delivered++;
    } else if (pushResult.gone) {
      expired++;
      await markSubscriptionInactiveById(job.user_id, sub.id, nowIso);
    } else {
      failed++;
      lastError = pushResult.error ?? pushResult.errorCode ?? "PUSH_FAILED";
      if (
        !pushResult.errorCode ||
        !NON_RETRYABLE_PUSH_CODES.has(pushResult.errorCode)
      ) {
        anyRetryableFailure = true;
      }
    }
  }

  if (delivered === 0 && expired === subs.length) {
    lastError = "ALL_SUBSCRIPTIONS_EXPIRED";
  }

  return {
    delivered,
    expired,
    failed,
    noActiveSubs: false,
    shouldRetry:
      delivered === 0 &&
      failed > 0 &&
      anyRetryableFailure &&
      job.attempts < MAX_PUSH_ATTEMPTS,
    lastError,
  };
}

/**
 * Atomically updates a claimed notification job only if this worker still holds
 * its exclusive fencing token (`claim_token`). Prevents a slow/stalled worker
 * from overwriting or finalizing a job after another worker reclaimed it.
 */
export async function updateClaimedJobIfOwned(
  userId: string,
  jobId: string,
  claimToken: string,
  patch: Partial<NotificationJobRow>
): Promise<boolean> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return false;
    const ref = db.collection("notification_jobs").doc(jobId);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return false;
      const fresh = snap.data() as NotificationJobRow;
      if (fresh.status !== "processing" || fresh.claim_token !== claimToken) {
        return false;
      }
      tx.update(ref, patch);
      return true;
    });
  }
  if (!isLocalHarnessAllowed()) return false;
  return Boolean(
    mutateHarnessCollection<NotificationJobRow>(
      "notification_jobs",
      userId,
      (rows) => {
        const fresh = rows.find((r) => r.id === jobId);
        if (
          !fresh ||
          fresh.status !== "processing" ||
          fresh.claim_token !== claimToken
        ) {
          return { nextRows: rows, result: false };
        }
        return {
          nextRows: rows.map((r) => (r.id === jobId ? { ...r, ...patch } : r)),
          result: true,
        };
      }
    )
  );
}

async function isClaimStillOwned(
  userId: string,
  jobId: string,
  claimToken: string
): Promise<boolean> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return false;
    const snap = await db.collection("notification_jobs").doc(jobId).get();
    if (!snap.exists) return false;
    const fresh = snap.data() as NotificationJobRow;
    return fresh.status === "processing" && fresh.claim_token === claimToken;
  }
  if (!isLocalHarnessAllowed()) return false;
  const rows = getHarnessCollection<NotificationJobRow>(
    "notification_jobs",
    userId
  );
  const fresh = rows.find((r) => r.id === jobId);
  return Boolean(
    fresh && fresh.status === "processing" && fresh.claim_token === claimToken
  );
}

export async function dispatchDueNotificationJobs(
  now: Date = new Date()
): Promise<{
  processed: number;
  sentCount: number;
  deferredCount: number;
  skippedCount: number;
  failedCount: number;
  retriedCount: number;
  pushSentCount: number;
  pushFailedCount: number;
  expiredRemovedCount: number;
}> {
  const nowIso = now.toISOString();
  const staleProcessingCutoffIso = new Date(
    now.getTime() - 5 * 60_000
  ).toISOString();
  const retryAtIso = new Date(now.getTime() + PUSH_RETRY_DELAY_MS).toISOString();

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);

    const [pendingSnap, deferredSnap, staleSnap] = await Promise.all([
      db
        .collection("notification_jobs")
        .where("status", "==", "pending")
        .where("scheduled_for", "<=", nowIso)
        .orderBy("scheduled_for", "asc")
        .limit(50)
        .get(),
      db
        .collection("notification_jobs")
        .where("status", "==", "deferred")
        .where("scheduled_for", "<=", nowIso)
        .orderBy("scheduled_for", "asc")
        .limit(50)
        .get(),
      db
        .collection("notification_jobs")
        .where("status", "==", "processing")
        .where("updated_at", "<=", staleProcessingCutoffIso)
        .orderBy("updated_at", "asc")
        .limit(20)
        .get()
        .catch((err) => {
          console.error("[notifications] Stale job recovery query failed", {
            error: err instanceof Error ? err.message : "QUERY_ERROR",
          });
          return null;
        }),
    ]);

    const jobDocs = [
      ...pendingSnap.docs,
      ...deferredSnap.docs,
      ...(staleSnap ? staleSnap.docs : []),
    ];
    let processed = 0;
    let sentCount = 0;
    let deferredCount = 0;
    let skippedCount = 0;
    let failedCount = 0;
    let retriedCount = 0;
    let pushSentCount = 0;
    let pushFailedCount = 0;
    let expiredRemovedCount = 0;

    for (const jobDoc of jobDocs) {
      // Atomically claim the job with a unique fencing token so a slow worker
      // cannot continue processing or overwrite a reclaimed job.
      const claimToken = crypto.randomUUID();
      const claimOutcome = await db.runTransaction(async (tx) => {
        const snap = await tx.get(jobDoc.ref);
        if (!snap.exists) return { kind: "skip" as const };
        const fresh = snap.data() as NotificationJobRow;
        const isStaleProcessing =
          fresh.status === "processing" &&
          fresh.updated_at <= staleProcessingCutoffIso;
        if (
          (!isStaleProcessing &&
            fresh.status !== "pending" &&
            fresh.status !== "deferred") ||
          fresh.scheduled_for > nowIso
        ) {
          return { kind: "skip" as const };
        }
        if (isStaleProcessing && (fresh.attempts ?? 0) >= MAX_PUSH_ATTEMPTS) {
          tx.update(jobDoc.ref, {
            status: "failed",
            claim_token: null,
            last_error: "Processing timed out across max attempts.",
            updated_at: nowIso,
          });
          return { kind: "expired_max_attempts" as const };
        }
        const nextAttempts = (fresh.attempts ?? 0) + 1;
        tx.update(jobDoc.ref, {
          status: "processing",
          claim_token: claimToken,
          attempts: nextAttempts,
          updated_at: nowIso,
        });
        return {
          kind: "claimed" as const,
          job: { ...fresh, attempts: nextAttempts, claim_token: claimToken },
        };
      });

      if (claimOutcome.kind === "expired_max_attempts") {
        processed++;
        failedCount++;
        continue;
      }
      if (claimOutcome.kind !== "claimed") continue;
      const claimedJob = claimOutcome.job;
      processed++;

      try {
        const prefs = await getNotificationPreferences(claimedJob.user_id);

        if (prefs.category_settings?.[claimedJob.category] === false) {
          const updated = await updateClaimedJobIfOwned(
            claimedJob.user_id,
            claimedJob.id,
            claimToken,
            {
              status: "cancelled",
              claim_token: null,
              last_error: null,
              updated_at: nowIso,
            }
          );
          if (updated) skippedCount++;
          continue;
        }

        const quietExitUtc = computeNextQuietExitUtc(now, prefs);
        if (quietExitUtc) {
          const updated = await updateClaimedJobIfOwned(
            claimedJob.user_id,
            claimedJob.id,
            claimToken,
            {
              status: "deferred",
              claim_token: null,
              scheduled_for: quietExitUtc,
              attempts: Math.max(0, claimedJob.attempts - 1),
              updated_at: nowIso,
            }
          );
          if (updated) deferredCount++;
          continue;
        }

        if (!(await isClaimStillOwned(claimedJob.user_id, claimedJob.id, claimToken))) {
          continue;
        }

        if (prefs.in_app_enabled) {
          const historyId = hashIdempotencyKey(claimedJob.dedupe_key);
          const histRef = userCollection(
            db,
            claimedJob.user_id,
            "notification_history"
          ).doc(historyId);
          await db.runTransaction(async (tx) => {
            const jobSnap = await tx.get(jobDoc.ref);
            if (!jobSnap.exists) return;
            const liveJob = jobSnap.data() as NotificationJobRow;
            if (
              liveJob.status !== "processing" ||
              liveJob.claim_token !== claimToken
            ) {
              return;
            }
            const histSnap = await tx.get(histRef);
            if (!histSnap.exists) {
              const historyRow: NotificationHistoryRow = {
                id: historyId,
                user_id: claimedJob.user_id,
                job_id: claimedJob.id,
                category: claimedJob.category,
                title: claimedJob.title,
                body: claimedJob.body,
                action_url:
                  (claimedJob.payload?.actionUrl as string | undefined) ??
                  "/notifications",
                is_read: false,
                read_at: null,
                snoozed_until: null,
                dismissed_at: null,
                dedupe_key: claimedJob.dedupe_key,
                created_at: nowIso,
              };
              tx.set(histRef, historyRow);
            }
          });
        }

        if (prefs.push_enabled) {
          if (!(await isClaimStillOwned(claimedJob.user_id, claimedJob.id, claimToken))) {
            continue;
          }
          const pushOutcome = await deliverJobToUserPushSubscriptions(
            claimedJob,
            nowIso
          );
          pushSentCount += pushOutcome.delivered;
          pushFailedCount += pushOutcome.failed;
          expiredRemovedCount += pushOutcome.expired;

          if (pushOutcome.shouldRetry) {
            const updated = await updateClaimedJobIfOwned(
              claimedJob.user_id,
              claimedJob.id,
              claimToken,
              {
                status: "pending",
                claim_token: null,
                scheduled_for: retryAtIso,
                last_error: pushOutcome.lastError,
                updated_at: nowIso,
              }
            );
            if (updated) retriedCount++;
          } else if (
            pushOutcome.delivered === 0 &&
            (pushOutcome.failed > 0 ||
              (!prefs.in_app_enabled &&
                (pushOutcome.noActiveSubs || pushOutcome.expired > 0)))
          ) {
            const updated = await updateClaimedJobIfOwned(
              claimedJob.user_id,
              claimedJob.id,
              claimToken,
              {
                status: "failed",
                claim_token: null,
                last_error: pushOutcome.lastError,
                updated_at: nowIso,
              }
            );
            if (updated) failedCount++;
          } else {
            const updated = await updateClaimedJobIfOwned(
              claimedJob.user_id,
              claimedJob.id,
              claimToken,
              {
                status: "sent",
                claim_token: null,
                last_error: pushOutcome.lastError,
                updated_at: nowIso,
              }
            );
            if (updated) sentCount++;
          }
        } else {
          const updated = await updateClaimedJobIfOwned(
            claimedJob.user_id,
            claimedJob.id,
            claimToken,
            {
              status: "sent",
              claim_token: null,
              last_error: null,
              updated_at: nowIso,
            }
          );
          if (updated) sentCount++;
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "DISPATCH_ERROR";
        console.error("[notifications] Job dispatch failed", {
          jobId: claimedJob.id,
          error: message,
        });
        const retryable = claimedJob.attempts < MAX_PUSH_ATTEMPTS;
        const updated = await updateClaimedJobIfOwned(
          claimedJob.user_id,
          claimedJob.id,
          claimToken,
          {
            status: retryable ? "pending" : "failed",
            claim_token: null,
            ...(retryable ? { scheduled_for: retryAtIso } : {}),
            last_error: message.slice(0, 220),
            updated_at: nowIso,
          }
        );
        if (updated) {
          if (retryable) retriedCount++;
          else failedCount++;
        }
      }
    }

    return {
      processed,
      sentCount,
      deferredCount,
      skippedCount,
      failedCount,
      retriedCount,
      pushSentCount,
      pushFailedCount,
      expiredRemovedCount,
    };
  }

  if (!isLocalHarnessAllowed()) {
    return {
      processed: 0,
      sentCount: 0,
      deferredCount: 0,
      skippedCount: 0,
      failedCount: 0,
      retriedCount: 0,
      pushSentCount: 0,
      pushFailedCount: 0,
      expiredRemovedCount: 0,
    };
  }

  const state = loadHarnessState();
  const allJobs = (state.collections.notification_jobs ??
    []) as unknown as NotificationJobRow[];
  const dueJobs = allJobs
    .filter((j) => {
      if (j.status === "processing" && j.updated_at <= staleProcessingCutoffIso) {
        return true;
      }
      return (
        (j.status === "pending" || j.status === "deferred") &&
        j.scheduled_for <= nowIso
      );
    })
    .sort((a, b) => a.scheduled_for.localeCompare(b.scheduled_for));

  let processed = 0;
  let sentCount = 0;
  let deferredCount = 0;
  let skippedCount = 0;
  let failedCount = 0;
  let retriedCount = 0;
  let pushSentCount = 0;
  let pushFailedCount = 0;
  let expiredRemovedCount = 0;

  for (const job of dueJobs) {
    // Atomically claim the job in the local harness with a unique fencing token.
    const claimToken = crypto.randomUUID();
    const claimOutcome = mutateHarnessCollection<NotificationJobRow>(
      "notification_jobs",
      job.user_id,
      (rows) => {
        const fresh = rows.find((r) => r.id === job.id);
        if (!fresh) {
          return { nextRows: rows, result: { kind: "skip" as const } };
        }
        const isStaleProcessing =
          fresh.status === "processing" &&
          fresh.updated_at <= staleProcessingCutoffIso;
        if (
          (!isStaleProcessing &&
            fresh.status !== "pending" &&
            fresh.status !== "deferred") ||
          fresh.scheduled_for > nowIso
        ) {
          return { nextRows: rows, result: { kind: "skip" as const } };
        }
        if (isStaleProcessing && (fresh.attempts ?? 0) >= MAX_PUSH_ATTEMPTS) {
          return {
            nextRows: rows.map((r) =>
              r.id === job.id
                ? {
                    ...r,
                    status: "failed",
                    claim_token: null,
                    last_error: "Processing timed out across max attempts.",
                    updated_at: nowIso,
                  }
                : r
            ),
            result: { kind: "expired_max_attempts" as const },
          };
        }
        const claimed: NotificationJobRow = {
          ...fresh,
          status: "processing",
          claim_token: claimToken,
          attempts: (fresh.attempts ?? 0) + 1,
          updated_at: nowIso,
        };
        return {
          nextRows: rows.map((r) => (r.id === job.id ? claimed : r)),
          result: { kind: "claimed" as const, job: claimed },
        };
      }
    ) as
      | { kind: "skip" }
      | { kind: "expired_max_attempts" }
      | { kind: "claimed"; job: NotificationJobRow };

    if (claimOutcome.kind === "expired_max_attempts") {
      processed++;
      failedCount++;
      continue;
    }
    if (claimOutcome.kind !== "claimed") continue;
    const claimedJob = claimOutcome.job;
    processed++;

    try {
      const prefs = await getNotificationPreferences(claimedJob.user_id);

      if (prefs.category_settings?.[claimedJob.category] === false) {
        const updated = await updateClaimedJobIfOwned(
          claimedJob.user_id,
          claimedJob.id,
          claimToken,
          {
            status: "cancelled",
            claim_token: null,
            last_error: null,
            updated_at: nowIso,
          }
        );
        if (updated) skippedCount++;
        continue;
      }

      const quietExitUtc = computeNextQuietExitUtc(now, prefs);
      if (quietExitUtc) {
        const updated = await updateClaimedJobIfOwned(
          claimedJob.user_id,
          claimedJob.id,
          claimToken,
          {
            status: "deferred",
            claim_token: null,
            scheduled_for: quietExitUtc,
            attempts: Math.max(0, claimedJob.attempts - 1),
            updated_at: nowIso,
          }
        );
        if (updated) deferredCount++;
        continue;
      }

      if (!(await isClaimStillOwned(claimedJob.user_id, claimedJob.id, claimToken))) {
        continue;
      }

      if (prefs.in_app_enabled) {
        const historyId = hashIdempotencyKey(claimedJob.dedupe_key);
        const historyWrittenOrOwned = mutateHarnessState<boolean>((st) => {
          const jobRows = (st.collections.notification_jobs ??
            []) as unknown as NotificationJobRow[];
          const liveJob = jobRows.find((r) => r.id === claimedJob.id);
          if (
            !liveJob ||
            liveJob.status !== "processing" ||
            liveJob.claim_token !== claimToken
          ) {
            return false;
          }
          const histRows = (st.collections.notification_history ??
            []) as unknown as NotificationHistoryRow[];
          const dup = histRows.some(
            (h) =>
              h.user_id === claimedJob.user_id &&
              (h.id === historyId || h.dedupe_key === claimedJob.dedupe_key)
          );
          if (!dup) {
            const historyRow: NotificationHistoryRow = {
              id: historyId,
              user_id: claimedJob.user_id,
              job_id: claimedJob.id,
              category: claimedJob.category,
              title: claimedJob.title,
              body: claimedJob.body,
              action_url:
                (claimedJob.payload?.actionUrl as string | undefined) ??
                "/notifications",
              is_read: false,
              read_at: null,
              snoozed_until: null,
              dismissed_at: null,
              dedupe_key: claimedJob.dedupe_key,
              created_at: nowIso,
            };
            st.collections.notification_history = [
              ...histRows,
              historyRow,
            ] as unknown as Array<Record<string, unknown>>;
          }
          return true;
        });
        if (!historyWrittenOrOwned) continue;
      }

      if (prefs.push_enabled) {
        if (!(await isClaimStillOwned(claimedJob.user_id, claimedJob.id, claimToken))) {
          continue;
        }
        const pushOutcome = await deliverJobToUserPushSubscriptions(
          claimedJob,
          nowIso
        );
        pushSentCount += pushOutcome.delivered;
        pushFailedCount += pushOutcome.failed;
        expiredRemovedCount += pushOutcome.expired;

        if (pushOutcome.shouldRetry) {
          const updated = await updateClaimedJobIfOwned(
            claimedJob.user_id,
            claimedJob.id,
            claimToken,
            {
              status: "pending",
              claim_token: null,
              scheduled_for: retryAtIso,
              last_error: pushOutcome.lastError,
              updated_at: nowIso,
            }
          );
          if (updated) retriedCount++;
        } else if (
          pushOutcome.delivered === 0 &&
          (pushOutcome.failed > 0 ||
            (!prefs.in_app_enabled &&
              (pushOutcome.noActiveSubs || pushOutcome.expired > 0)))
        ) {
          const updated = await updateClaimedJobIfOwned(
            claimedJob.user_id,
            claimedJob.id,
            claimToken,
            {
              status: "failed",
              claim_token: null,
              last_error: pushOutcome.lastError,
              updated_at: nowIso,
            }
          );
          if (updated) failedCount++;
        } else {
          const updated = await updateClaimedJobIfOwned(
            claimedJob.user_id,
            claimedJob.id,
            claimToken,
            {
              status: "sent",
              claim_token: null,
              last_error: pushOutcome.lastError,
              updated_at: nowIso,
            }
          );
          if (updated) sentCount++;
        }
      } else {
        const updated = await updateClaimedJobIfOwned(
          claimedJob.user_id,
          claimedJob.id,
          claimToken,
          {
            status: "sent",
            claim_token: null,
            last_error: null,
            updated_at: nowIso,
          }
        );
        if (updated) sentCount++;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "DISPATCH_ERROR";
      console.error("[notifications] Job dispatch failed", {
        jobId: claimedJob.id,
        error: message,
      });
      const retryable = claimedJob.attempts < MAX_PUSH_ATTEMPTS;
      const updated = await updateClaimedJobIfOwned(
        claimedJob.user_id,
        claimedJob.id,
        claimToken,
        {
          status: retryable ? "pending" : "failed",
          claim_token: null,
          ...(retryable ? { scheduled_for: retryAtIso } : {}),
          last_error: message.slice(0, 220),
          updated_at: nowIso,
        }
      );
      if (updated) {
        if (retryable) retriedCount++;
        else failedCount++;
      }
    }
  }

  return {
    processed,
    sentCount,
    deferredCount,
    skippedCount,
    failedCount,
    retriedCount,
    pushSentCount,
    pushFailedCount,
    expiredRemovedCount,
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
    for (let i = 0; i < snap.docs.length; i += 450) {
      const batch = db.batch();
      snap.docs
        .slice(i, i + 450)
        .forEach((doc) =>
          batch.update(doc.ref, { is_read: true, read_at: nowIso })
        );
      await batch.commit();
    }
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
