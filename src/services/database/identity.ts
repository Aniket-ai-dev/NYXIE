import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { APP_CONFIG, type ModuleKey } from "@/lib/config";
import {
  normalizeDashboardWidgets,
  type DashboardWidgetPref,
} from "@/lib/dashboard/widgets";
import {
  getServerEnv,
  isFirebaseConfigured,
  isLocalHarnessAllowed,
} from "@/lib/env";
import {
  getAdminAuth,
  getAdminDb,
  getAdminStorage,
} from "@/lib/firebase/admin";
import {
  userCollection,
  userDoc,
  userMetaDoc,
} from "@/lib/firebase/firestore";
import {
  type HarnessState,
  ensureHarnessUserIdentity,
  loadHarnessState,
  saveHarnessState,
} from "@/services/database/harness";
import type {
  AuditLogRow,
  EnabledModulesMap,
  ProfileRow,
  UserPreferencesRow,
  UserSettingsRow,
} from "@/types/database";

export interface UserIdentityBundle {
  profile: ProfileRow;
  preferences: UserPreferencesRow;
  settings: UserSettingsRow;
  recentAuditLogs: AuditLogRow[];
}

function sanitizeExternalAvatarUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function buildDefaultProfile(
  userId: string,
  displayName: string,
  avatarUrl?: string | null
): ProfileRow {
  const now = new Date().toISOString();
  return {
    id: userId,
    user_id: userId,
    display_name: displayName,
    avatar_url: sanitizeExternalAvatarUrl(avatarUrl),
    onboarding_completed: false,
    created_at: now,
    updated_at: now,
  };
}

function buildDefaultPreferences(userId: string): UserPreferencesRow {
  const now = new Date().toISOString();
  return {
    id: userId,
    user_id: userId,
    currency: APP_CONFIG.defaultCurrency,
    timezone: APP_CONFIG.defaultTimezone,
    wake_time_local: "06:30",
    sleep_time_local: "22:30",
    monthly_budget_target_minor: 0,
    enabled_modules: { ...APP_CONFIG.defaultEnabledModules },
    created_at: now,
    updated_at: now,
  };
}

function buildDefaultSettings(userId: string): UserSettingsRow {
  const now = new Date().toISOString();
  return {
    id: userId,
    user_id: userId,
    theme_mode: "light",
    compact_mode: false,
    date_format: "dd MMM yyyy",
    week_starts_on: 1,
    welcome_tour_completed: false,
    created_at: now,
    updated_at: now,
  };
}

export async function ensureFirebaseUserIdentity(
  userId: string,
  displayName: string,
  avatarUrl?: string | null
): Promise<{ isNewUser: boolean; onboardingCompleted: boolean }> {
  const db = getAdminDb();
  if (!db) {
    return { isNewUser: false, onboardingCompleted: false };
  }

  const profileRef = userMetaDoc(db, userId, "profile");
  const prefRef = userMetaDoc(db, userId, "preferences");
  const settingsRef = userMetaDoc(db, userId, "settings");

  const [pSnap, prSnap, sSnap] = await Promise.all([
    profileRef.get(),
    prefRef.get(),
    settingsRef.get(),
  ]);

  const safeAvatarUrl = sanitizeExternalAvatarUrl(avatarUrl);
  const existingProfile = pSnap.exists ? (pSnap.data() as ProfileRow) : null;
  const batch = db.batch();
  let dirty = false;

  if (!pSnap.exists) {
    batch.set(profileRef, buildDefaultProfile(userId, displayName, safeAvatarUrl));
    dirty = true;
  } else if (safeAvatarUrl && !existingProfile?.avatar_url) {
    batch.set(
      profileRef,
      {
        avatar_url: safeAvatarUrl,
        updated_at: new Date().toISOString(),
      },
      { merge: true }
    );
    dirty = true;
  }
  if (!prSnap.exists) {
    batch.set(prefRef, buildDefaultPreferences(userId));
    dirty = true;
  }
  if (!sSnap.exists) {
    batch.set(settingsRef, buildDefaultSettings(userId));
    dirty = true;
  }

  if (dirty) {
    await batch.commit();
  }

  return {
    isNewUser: !pSnap.exists,
    onboardingCompleted: Boolean(existingProfile?.onboarding_completed),
  };
}

export async function getUserIdentityBundle(
  userId: string
): Promise<UserIdentityBundle | null> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return null;

    await ensureFirebaseUserIdentity(userId, "User");

    const [profileSnap, prefSnap, settingsSnap, auditSnap] = await Promise.all([
      userMetaDoc(db, userId, "profile").get(),
      userMetaDoc(db, userId, "preferences").get(),
      userMetaDoc(db, userId, "settings").get(),
      userCollection(db, userId, "audit_logs")
        .orderBy("created_at", "desc")
        .limit(25)
        .get(),
    ]);

    if (!profileSnap.exists || !prefSnap.exists || !settingsSnap.exists) {
      return null;
    }

    return {
      profile: profileSnap.data() as ProfileRow,
      preferences: prefSnap.data() as UserPreferencesRow,
      settings: settingsSnap.data() as UserSettingsRow,
      recentAuditLogs: auditSnap.docs.map((d) => d.data() as AuditLogRow),
    };
  }

  if (!isLocalHarnessAllowed()) return null;
  const state = loadHarnessState();
  const user = state.users.find((u) => u.id === userId);
  if (!user) return null;

  ensureHarnessUserIdentity(state, userId, user.email.split("@")[0] ?? "User");
  saveHarnessState(state);

  const profile = state.profiles.find((p) => p.user_id === userId)!;
  const preferences = state.user_preferences.find((p) => p.user_id === userId)!;
  const settings = state.user_settings.find((s) => s.user_id === userId)!;
  const recentAuditLogs = state.audit_logs
    .filter((a) => a.user_id === userId)
    .slice(0, 25);

  return { profile, preferences, settings, recentAuditLogs };
}

export async function updateOnboardingData(
  userId: string,
  input: {
    displayName: string;
    currency: string;
    timezone: string;
    monthlyBudgetTargetMinor: number;
    wakeTimeLocal: string;
    sleepTimeLocal: string;
    enabledModules: EnabledModulesMap;
    onboardingCompleted?: boolean;
  }
): Promise<void> {
  const now = new Date().toISOString();

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new Error("Firestore unavailable.");

    await ensureFirebaseUserIdentity(userId, input.displayName || "User");
    await Promise.all([
      userMetaDoc(db, userId, "profile").set(
        {
          display_name: input.displayName,
          onboarding_completed: input.onboardingCompleted ?? true,
          updated_at: now,
        },
        { merge: true }
      ),
      userMetaDoc(db, userId, "preferences").set(
        {
          currency: input.currency,
          timezone: input.timezone,
          monthly_budget_target_minor: input.monthlyBudgetTargetMinor,
          wake_time_local: input.wakeTimeLocal,
          sleep_time_local: input.sleepTimeLocal,
          enabled_modules: input.enabledModules,
          updated_at: now,
        },
        { merge: true }
      ),
    ]);
    return;
  }

  if (!isLocalHarnessAllowed()) throw new Error("Database unavailable.");
  const state = loadHarnessState();
  ensureHarnessUserIdentity(state, userId, input.displayName || "User");

  const profile = state.profiles.find((p) => p.user_id === userId);
  if (profile) {
    profile.display_name = input.displayName;
    profile.onboarding_completed = input.onboardingCompleted ?? true;
    profile.updated_at = now;
  }

  const prefs = state.user_preferences.find((p) => p.user_id === userId);
  if (prefs) {
    prefs.currency = input.currency;
    prefs.timezone = input.timezone;
    prefs.monthly_budget_target_minor = input.monthlyBudgetTargetMinor;
    prefs.wake_time_local = input.wakeTimeLocal;
    prefs.sleep_time_local = input.sleepTimeLocal;
    prefs.enabled_modules = input.enabledModules;
    prefs.updated_at = now;
  }

  saveHarnessState(state);
}

export async function updateProfileAndSettingsData(
  userId: string,
  input: {
    displayName: string;
    currency: string;
    timezone: string;
    wakeTimeLocal: string;
    sleepTimeLocal: string;
    monthlyBudgetTargetMinor: number;
    enabledModules: EnabledModulesMap;
    themeMode: "light" | "dark" | "high_contrast";
    compactMode: boolean;
    dateFormat: string;
    weekStartsOn: number;
  }
): Promise<void> {
  const now = new Date().toISOString();

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new Error("Firestore unavailable.");

    await Promise.all([
      userMetaDoc(db, userId, "profile").set(
        { display_name: input.displayName, updated_at: now },
        { merge: true }
      ),
      userMetaDoc(db, userId, "preferences").set(
        {
          currency: input.currency,
          timezone: input.timezone,
          wake_time_local: input.wakeTimeLocal,
          sleep_time_local: input.sleepTimeLocal,
          monthly_budget_target_minor: input.monthlyBudgetTargetMinor,
          enabled_modules: input.enabledModules,
          updated_at: now,
        },
        { merge: true }
      ),
      userMetaDoc(db, userId, "settings").set(
        {
          theme_mode: input.themeMode,
          compact_mode: input.compactMode,
          date_format: input.dateFormat,
          week_starts_on: input.weekStartsOn,
          updated_at: now,
        },
        { merge: true }
      ),
    ]);
    return;
  }

  if (!isLocalHarnessAllowed()) throw new Error("Database unavailable.");
  const state = loadHarnessState();
  ensureHarnessUserIdentity(state, userId, input.displayName);

  const profile = state.profiles.find((p) => p.user_id === userId);
  if (profile) {
    profile.display_name = input.displayName;
    profile.updated_at = now;
  }

  const prefs = state.user_preferences.find((p) => p.user_id === userId);
  if (prefs) {
    prefs.currency = input.currency;
    prefs.timezone = input.timezone;
    prefs.wake_time_local = input.wakeTimeLocal;
    prefs.sleep_time_local = input.sleepTimeLocal;
    prefs.monthly_budget_target_minor = input.monthlyBudgetTargetMinor;
    prefs.enabled_modules = input.enabledModules;
    prefs.updated_at = now;
  }

  const settings = state.user_settings.find((s) => s.user_id === userId);
  if (settings) {
    settings.theme_mode = input.themeMode;
    settings.compact_mode = input.compactMode;
    settings.date_format = input.dateFormat;
    settings.week_starts_on = input.weekStartsOn;
    settings.updated_at = now;
  }

  saveHarnessState(state);
}

export const EXPORT_COLLECTIONS = [
  "wallets",
  "budgets",
  "budget_categories",
  "transactions",
  "recurring_transactions",
  "savings_goals",
  "savings_contributions",
  "products",
  "product_prices",
  "shopping_lists",
  "shopping_list_items",
  "food_items",
  "meals",
  "meal_entries",
  "nutrition_logs",
  "daily_logs",
  "reviews",
  "joy_items",
  "travel_items",
  "tasks",
  "routines",
  "routine_items",
  "reminders",
  "habits",
  "habit_logs",
  "goals",
  "goal_milestones",
  "ai_conversations",
  "ai_messages",
  "ai_usage_logs",
  "notification_history",
] as const;

const MAX_EXPORT_AUDIT_LOGS = 5_000;

export async function exportUserSnapshot(userId: string) {
  const identity = await getUserIdentityBundle(userId);
  if (!identity) {
    throw new Error("User identity not found.");
  }

  const domainData: Record<string, unknown[]> = {};
  let auditLogs: AuditLogRow[] = identity.recentAuditLogs;
  let auditLogsHasMore = false;

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new Error("Firestore unavailable.");

    await Promise.all(
      EXPORT_COLLECTIONS.map(async (col) => {
        const snap = await userCollection(db, userId, col).get();
        domainData[col] = snap.docs.map((d) => d.data());
      })
    );

    const [notifPrefSnap, aiPrefSnap, nutrGoalSnap, aiConnSnap, allAuditSnap] =
      await Promise.all([
        userMetaDoc(db, userId, "notification_preferences").get(),
        userMetaDoc(db, userId, "ai_preferences").get(),
        userMetaDoc(db, userId, "nutrition_goals").get(),
        userCollection(db, userId, "ai_connections").get(),
        userCollection(db, userId, "audit_logs")
          .orderBy("created_at", "desc")
          .limit(MAX_EXPORT_AUDIT_LOGS + 1)
          .get(),
      ]);

    const mappedAudit = allAuditSnap.docs.map((d) => d.data() as AuditLogRow);
    auditLogsHasMore = mappedAudit.length > MAX_EXPORT_AUDIT_LOGS;
    auditLogs = mappedAudit.slice(0, MAX_EXPORT_AUDIT_LOGS);

    domainData.notification_preferences = notifPrefSnap.exists
      ? [notifPrefSnap.data()]
      : [];
    domainData.ai_preferences = aiPrefSnap.exists ? [aiPrefSnap.data()] : [];
    domainData.nutrition_goals = nutrGoalSnap.exists
      ? [nutrGoalSnap.data()]
      : [];

    // Export only safe metadata for ai_connections (never encrypted_key / iv / tag)
    domainData.ai_connections = aiConnSnap.docs.map((d) => {
      const row = d.data();
      return {
        id: row.id,
        provider: row.provider,
        model_id: row.model_id,
        label: row.label,
        key_last4: row.key_last4,
        is_active: row.is_active,
        created_at: row.created_at,
      };
    });
  } else if (isLocalHarnessAllowed()) {
    const state = loadHarnessState();
    const userAudit = state.audit_logs.filter((a) => a.user_id === userId);
    auditLogsHasMore = userAudit.length > MAX_EXPORT_AUDIT_LOGS;
    auditLogs = userAudit.slice(0, MAX_EXPORT_AUDIT_LOGS);
    for (const table of [
      ...EXPORT_COLLECTIONS,
      "ai_preferences",
      "nutrition_goals",
      "notification_preferences",
    ]) {
      domainData[table] = (state.collections[table] ?? []).filter(
        (r) => r.user_id === userId
      );
    }
    domainData.ai_connections = (state.collections.ai_connections ?? [])
      .filter((r) => r.user_id === userId)
      .map((row) => ({
        id: row.id,
        provider: row.provider,
        model_id: row.model_id,
        label: row.label,
        key_last4: row.key_last4,
        is_active: row.is_active,
        created_at: row.created_at,
      }));
  }

  return {
    app: "NYXIE",
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    appName: APP_CONFIG.appName,
    profile: identity.profile,
    preferences: identity.preferences,
    settings: identity.settings,
    auditLogs,
    auditLogsCount: auditLogs.length,
    auditLogsHasMore,
    modules: domainData,
  };
}

const NOTIFICATION_JOB_DELETE_BATCH_SIZE = 400;

async function purgeFirebaseUserData(
  db: NonNullable<ReturnType<typeof getAdminDb>>,
  userId: string
): Promise<void> {
  // 1. Recursively delete /users/{userId} and all nested subcollections (meta, collections, ai_connections, audit_logs, etc.)
  await db.recursiveDelete(userDoc(db, userId));

  // 2. Delete top-level notification_jobs owned by userId in bounded batches
  const jobsSnap = await db
    .collection("notification_jobs")
    .where("user_id", "==", userId)
    .get();
  if (!jobsSnap.empty) {
    for (
      let i = 0;
      i < jobsSnap.docs.length;
      i += NOTIFICATION_JOB_DELETE_BATCH_SIZE
    ) {
      const batch = db.batch();
      jobsSnap.docs
        .slice(i, i + NOTIFICATION_JOB_DELETE_BATCH_SIZE)
        .forEach((doc) => batch.delete(doc.ref));
      await batch.commit();
    }
  }

  // 3. Delete uploaded receipts in Firebase Storage (best-effort if bucket configured)
  try {
    const { firebaseStorageBucket } = getServerEnv();
    const storage = getAdminStorage();
    const bucket = storage
      ? firebaseStorageBucket
        ? storage.bucket(firebaseStorageBucket)
        : storage.bucket()
      : null;
    if (bucket?.name) {
      await bucket.deleteFiles({ prefix: `receipts/${userId}/` });
    }
  } catch {
    // Storage bucket optional on Spark plan
  }
}

function purgeHarnessUserData(
  state: HarnessState,
  userId: string,
  options?: { removeUserAccount?: boolean }
): void {
  if (options?.removeUserAccount) {
    state.users = state.users.filter((u) => u.id !== userId);
  }
  state.profiles = state.profiles.filter((p) => p.user_id !== userId);
  state.user_preferences = state.user_preferences.filter(
    (p) => p.user_id !== userId
  );
  state.user_settings = state.user_settings.filter((s) => s.user_id !== userId);
  state.audit_logs = state.audit_logs.filter((a) => a.user_id !== userId);

  for (const [key, rows] of Object.entries(state.collections)) {
    state.collections[key] = rows.filter((r) => r.user_id !== userId);
  }

  // Remove any locally saved receipt uploads under .tmp/receipts/{userId}
  try {
    const receiptDir = path.join(process.cwd(), ".tmp", "receipts", userId);
    fs.rmSync(receiptDir, { recursive: true, force: true });
  } catch {
    // Best-effort local cleanup
  }
}

/**
 * Permanently wipes all saved domain records, metadata, preferences, AI connections/chats,
 * notifications/jobs, audit logs, and uploaded receipts for a user while keeping their
 * authenticated account intact and resetting identity/preferences/settings to clean defaults.
 */
export async function clearAllUserData(userId: string): Promise<void> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    const adminAuth = getAdminAuth();
    if (!db || !adminAuth) throw new Error("Firebase Admin unavailable.");

    const authUser = await adminAuth.getUser(userId).catch(() => null);
    const displayName =
      authUser?.displayName?.trim() ||
      authUser?.email?.split("@")[0] ||
      "User";

    await purgeFirebaseUserData(db, userId);

    // Restore a clean default identity shell so the signed-in session keeps working
    await ensureFirebaseUserIdentity(userId, displayName, authUser?.photoURL);
    const now = new Date().toISOString();
    await Promise.all([
      userMetaDoc(db, userId, "profile").set(
        { onboarding_completed: true, updated_at: now },
        { merge: true }
      ),
      userMetaDoc(db, userId, "settings").set(
        { welcome_tour_completed: true, updated_at: now },
        { merge: true }
      ),
    ]);
    return;
  }

  if (!isLocalHarnessAllowed()) throw new Error("Database unavailable.");
  const state = loadHarnessState();
  const user = state.users.find((u) => u.id === userId);
  const displayName = user?.email.split("@")[0] || "User";

  purgeHarnessUserData(state, userId, { removeUserAccount: false });
  ensureHarnessUserIdentity(state, userId, displayName);

  const profile = state.profiles.find((p) => p.user_id === userId);
  if (profile) {
    profile.onboarding_completed = true;
  }
  const settings = state.user_settings.find((s) => s.user_id === userId);
  if (settings) {
    settings.welcome_tour_completed = true;
  }

  saveHarnessState(state);
}

export async function deleteUserAccountData(userId: string): Promise<void> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    const adminAuth = getAdminAuth();
    if (!db || !adminAuth) throw new Error("Firebase Admin unavailable.");

    await purgeFirebaseUserData(db, userId);
    // Delete Firebase Auth user record
    await adminAuth.deleteUser(userId);
    return;
  }

  if (!isLocalHarnessAllowed()) throw new Error("Database unavailable.");
  const state = loadHarnessState();
  purgeHarnessUserData(state, userId, { removeUserAccount: true });
  saveHarnessState(state);
}

export async function setWelcomeTourCompleted(
  userId: string,
  completed: boolean
): Promise<void> {
  const now = new Date().toISOString();

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new Error("Firestore unavailable.");

    await ensureFirebaseUserIdentity(userId, "User");
    await userMetaDoc(db, userId, "settings").set(
      {
        welcome_tour_completed: completed,
        updated_at: now,
      },
      { merge: true }
    );
    return;
  }

  if (!isLocalHarnessAllowed()) throw new Error("Database unavailable.");
  const state = loadHarnessState();
  ensureHarnessUserIdentity(state, userId, "User");

  const settings = state.user_settings.find((s) => s.user_id === userId);
  if (settings) {
    settings.welcome_tour_completed = completed;
    settings.updated_at = now;
  }
  saveHarnessState(state);
}

export async function patchUserSchedulePreferences(
  userId: string,
  patch: Partial<{
    currency: string;
    timezone: string;
    wake_time_local: string;
    sleep_time_local: string;
    monthly_budget_target_minor: number;
    enabled_modules: Partial<EnabledModulesMap>;
  }>
): Promise<{
  previousPreferences: UserPreferencesRow;
  nextPreferences: UserPreferencesRow;
}> {
  const bundle = await getUserIdentityBundle(userId);
  const current = bundle?.preferences ?? buildDefaultPreferences(userId);
  const now = new Date().toISOString();

  const next: UserPreferencesRow = {
    ...current,
    currency: patch.currency
      ? patch.currency.toUpperCase()
      : current.currency,
    timezone: patch.timezone ?? current.timezone,
    wake_time_local: patch.wake_time_local ?? current.wake_time_local,
    sleep_time_local: patch.sleep_time_local ?? current.sleep_time_local,
    monthly_budget_target_minor:
      patch.monthly_budget_target_minor ?? current.monthly_budget_target_minor,
    enabled_modules: patch.enabled_modules
      ? { ...current.enabled_modules, ...patch.enabled_modules }
      : { ...current.enabled_modules },
    updated_at: now,
  };

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new Error("Firestore unavailable.");
    await ensureFirebaseUserIdentity(userId, "User");
    await userMetaDoc(db, userId, "preferences").set(next, { merge: true });
    return { previousPreferences: current, nextPreferences: next };
  }

  if (!isLocalHarnessAllowed()) throw new Error("Database unavailable.");
  const state = loadHarnessState();
  ensureHarnessUserIdentity(state, userId, "User");
  const idx = state.user_preferences.findIndex((p) => p.user_id === userId);
  if (idx >= 0) {
    state.user_preferences[idx] = next;
  } else {
    state.user_preferences.push(next);
  }
  saveHarnessState(state);
  return { previousPreferences: current, nextPreferences: next };
}

export async function ensureModulesEnabled(
  userId: string,
  modules: ModuleKey[]
): Promise<ModuleKey[]> {
  const unique = Array.from(new Set(modules));
  if (!unique.length) return [];

  const bundle = await getUserIdentityBundle(userId);
  if (!bundle) return [];

  const toEnable = unique.filter((mod) => !bundle.preferences.enabled_modules[mod]);
  if (!toEnable.length) return [];

  const patchMap: Partial<EnabledModulesMap> = {};
  for (const mod of toEnable) {
    patchMap[mod] = true;
  }
  await patchUserSchedulePreferences(userId, { enabled_modules: patchMap });
  return toEnable;
}

export function generateDeterministicDocId(): string {
  return crypto.randomUUID();
}

/**
 * Persists presentation-only dashboard widget visibility & ordering on
 * meta/preferences without modifying enabled_modules, reminders, or data.
 */
export async function saveDashboardWidgets(
  userId: string,
  widgets: readonly unknown[]
): Promise<DashboardWidgetPref[]> {
  const normalized = normalizeDashboardWidgets(widgets);
  const now = new Date().toISOString();

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new Error("Firestore unavailable.");
    await ensureFirebaseUserIdentity(userId, "User");
    await userMetaDoc(db, userId, "preferences").set(
      {
        dashboard_widgets: normalized,
        updated_at: now,
      },
      { merge: true }
    );
    return normalized;
  }

  if (!isLocalHarnessAllowed()) throw new Error("Database unavailable.");
  const state = loadHarnessState();
  ensureHarnessUserIdentity(state, userId, "User");
  const prefs = state.user_preferences.find((p) => p.user_id === userId);
  if (prefs) {
    prefs.dashboard_widgets = normalized;
    prefs.updated_at = now;
  }
  saveHarnessState(state);
  return normalized;
}

export async function setUserThemeMode(
  userId: string,
  themeMode: "light" | "dark" | "high_contrast"
): Promise<void> {
  const now = new Date().toISOString();
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new Error("Firestore unavailable.");
    await ensureFirebaseUserIdentity(userId, "User");
    await userMetaDoc(db, userId, "settings").set(
      {
        theme_mode: themeMode,
        updated_at: now,
      },
      { merge: true }
    );
    return;
  }
  if (!isLocalHarnessAllowed()) throw new Error("Database unavailable.");
  const state = loadHarnessState();
  ensureHarnessUserIdentity(state, userId, "User");
  const settings = state.user_settings.find((s) => s.user_id === userId);
  if (settings) {
    settings.theme_mode = themeMode;
    settings.updated_at = now;
  }
  saveHarnessState(state);
}
