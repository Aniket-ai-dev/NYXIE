"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { APP_CONFIG } from "@/lib/config";
import { isFirebaseConfigured, isLocalHarnessAllowed } from "@/lib/env";
import { getAdminAuth } from "@/lib/firebase/admin";
import {
  firebaseSendEmailVerification,
  firebaseSendPasswordResetEmail,
  firebaseSignInWithEmail,
  firebaseSignUpWithEmail,
} from "@/lib/firebase/auth-rest";
import { parseMajorToMinor } from "@/lib/money";
import {
  hashIdentifier,
  recordAuditLog,
  recordSecurityEvent,
} from "@/lib/security/audit";
import { getTrustedClientIp } from "@/lib/security/client-ip";
import { checkRateLimitAsync } from "@/lib/security/rate-limit";
import { sanitizePlainText } from "@/lib/security/sanitize";
import {
  currencyCodeSchema,
  dateFormatSchema,
  hhmmSchema,
  ianaTimezoneSchema,
  themeModeSchema,
  weekStartsOnSchema,
} from "@/lib/validation/preferences";
import {
  FIREBASE_SESSION_COOKIE,
  getAuthenticatedUser,
  LOCAL_SESSION_COOKIE,
  requireAuthenticatedUser,
} from "@/services/auth/session";
import {
  ensureHarnessUserIdentity,
  hashPassword,
  loadHarnessState,
  revokeHarnessSessionToken,
  saveHarnessState,
  signHarnessSessionToken,
  verifyPassword,
} from "@/services/database/harness";
import {
  clearAllUserData,
  deleteUserAccountData,
  ensureFirebaseUserIdentity,
  updateOnboardingData,
  updateProfileAndSettingsData,
} from "@/services/database/identity";

export interface ActionState {
  status: "idle" | "error" | "success";
  message?: string;
}

const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

const signUpSchema = z.object({
  displayName: z.string().trim().min(2).max(80),
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
});

const signInSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1).max(128),
});

const resetSchema = z.object({
  email: z.string().trim().email(),
});

const updatePasswordSchema = z
  .object({
    password: z.string().min(8).max(128),
    confirmPassword: z.string().min(8).max(128),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "Passwords do not match.",
  });

async function getActionRequestMeta(): Promise<{ ip: string; secure: boolean }> {
  try {
    const hdrs = await headers();
    const ip = getTrustedClientIp({ headers: hdrs });
    const proto = hdrs.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const origin = hdrs.get("origin") ?? "";
    const secure =
      proto === "https" ||
      origin.startsWith("https://") ||
      process.env.VERCEL_ENV === "production";
    return { ip, secure };
  } catch {
    return { ip: "local", secure: process.env.VERCEL_ENV === "production" };
  }
}

export async function signUpAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const parsed = signUpSchema.safeParse({
    displayName: formData.get("displayName"),
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Invalid sign-up details.",
    };
  }

  const email = parsed.data.email.toLowerCase();
  const { ip, secure } = await getActionRequestMeta();
  const emailHash = hashIdentifier(email);
  const [ipRate, accountRate] = await Promise.all([
    checkRateLimitAsync(`auth:signup:ip:${ip}`, 10, 60_000),
    checkRateLimitAsync(`auth:signup:acct:${ip}:${emailHash}`, 5, 60_000),
  ]);
  if (ipRate.unavailable || accountRate.unavailable) {
    return {
      status: "error",
      message: "Authentication service temporarily unavailable. Try again shortly.",
    };
  }
  if (!ipRate.allowed || !accountRate.allowed) {
    recordSecurityEvent("rate_limit.exceeded", { ip, email, key: "auth:signup" });
    return {
      status: "error",
      message: "Too many attempts. Please wait a minute.",
    };
  }

  const displayName = sanitizePlainText(parsed.data.displayName, 80);
  const GENERIC_SIGNUP_ERROR =
    "Unable to create account with those details. Try signing in or resetting your password.";

  if (isFirebaseConfigured()) {
    const adminAuth = getAdminAuth();
    if (!adminAuth) {
      return { status: "error", message: "Firebase Auth unavailable." };
    }

    try {
      const created = await firebaseSignUpWithEmail(email, parsed.data.password);
      await adminAuth.updateUser(created.uid, { displayName });
      await ensureFirebaseUserIdentity(created.uid, displayName);
      void firebaseSendEmailVerification(created.idToken).catch(() => {});

      const sessionCookie = await adminAuth.createSessionCookie(
        created.idToken,
        { expiresIn: SESSION_DURATION_MS }
      );
      const cookieStore = await cookies();
      cookieStore.set(FIREBASE_SESSION_COOKIE, sessionCookie, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production" || secure,
        path: "/",
        maxAge: SESSION_DURATION_MS / 1000,
      });

      await recordAuditLog({
        userId: created.uid,
        action: "auth.signup",
        entityType: "user",
        entityId: created.uid,
      });
    } catch {
      recordSecurityEvent("auth.signup_rejected", {
        ip,
        email,
        reason: "firebase_signup_failed",
      });
      return {
        status: "error",
        message: GENERIC_SIGNUP_ERROR,
      };
    }

    redirect("/onboarding");
  }

  if (!isLocalHarnessAllowed()) {
    return { status: "error", message: "Firebase configuration is required." };
  }

  const state = loadHarnessState();
  if (state.users.some((u) => u.email.toLowerCase() === email)) {
    recordSecurityEvent("auth.signup_rejected", {
      ip,
      email,
      reason: "duplicate_email",
    });
    return {
      status: "error",
      message: GENERIC_SIGNUP_ERROR,
    };
  }

  const userId = crypto.randomUUID();
  const { hash, salt } = hashPassword(parsed.data.password);
  state.users.push({
    id: userId,
    email,
    passwordHash: hash,
    passwordSalt: salt,
    emailVerified: true,
    createdAt: new Date().toISOString(),
  });
  ensureHarnessUserIdentity(state, userId, displayName);
  saveHarnessState(state);

  const cookieStore = await cookies();
  cookieStore.set(LOCAL_SESSION_COOKIE, signHarnessSessionToken(userId), {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });

  await recordAuditLog({
    userId,
    action: "auth.signup",
    entityType: "user",
    entityId: userId,
  });

  redirect("/onboarding");
}

export async function signInAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const parsed = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { status: "error", message: "Enter a valid email and password." };
  }

  const email = parsed.data.email.toLowerCase();
  const { ip, secure } = await getActionRequestMeta();
  const emailHash = hashIdentifier(email);
  const [ipRate, accountRate] = await Promise.all([
    checkRateLimitAsync(`auth:signin:ip:${ip}`, 25, 60_000),
    checkRateLimitAsync(`auth:signin:acct:${ip}:${emailHash}`, 10, 60_000),
  ]);
  if (ipRate.unavailable || accountRate.unavailable) {
    return {
      status: "error",
      message: "Authentication service temporarily unavailable. Try again shortly.",
    };
  }
  if (!ipRate.allowed || !accountRate.allowed) {
    recordSecurityEvent("rate_limit.exceeded", { ip, email, key: "auth:signin" });
    return {
      status: "error",
      message: "Too many sign-in attempts. Wait a minute.",
    };
  }

  if (isFirebaseConfigured()) {
    const adminAuth = getAdminAuth();
    if (!adminAuth) {
      return { status: "error", message: "Firebase Auth unavailable." };
    }

    try {
      const signedIn = await firebaseSignInWithEmail(
        email,
        parsed.data.password
      );
      const sessionCookie = await adminAuth.createSessionCookie(
        signedIn.idToken,
        { expiresIn: SESSION_DURATION_MS }
      );

      const cookieStore = await cookies();
      cookieStore.set(FIREBASE_SESSION_COOKIE, sessionCookie, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production" || secure,
        path: "/",
        maxAge: SESSION_DURATION_MS / 1000,
      });

      await ensureFirebaseUserIdentity(
        signedIn.uid,
        signedIn.email.split("@")[0] ?? "User"
      );

      await recordAuditLog({
        userId: signedIn.uid,
        action: "auth.login",
        entityType: "user",
        entityId: signedIn.uid,
      });
    } catch {
      recordSecurityEvent("auth.login_failed", {
        ip,
        email,
        reason: "firebase_invalid_credentials",
      });
      return { status: "error", message: "Invalid email or password." };
    }

    redirect("/dashboard");
  }

  if (!isLocalHarnessAllowed()) {
    return { status: "error", message: "Firebase configuration is required." };
  }

  const state = loadHarnessState();
  const user = state.users.find((u) => u.email.toLowerCase() === email);
  if (
    !user ||
    !verifyPassword(parsed.data.password, user.passwordHash, user.passwordSalt)
  ) {
    recordSecurityEvent("auth.login_failed", {
      ip,
      email,
      reason: "harness_invalid_credentials",
    });
    return { status: "error", message: "Invalid email or password." };
  }

  const cookieStore = await cookies();
  cookieStore.set(LOCAL_SESSION_COOKIE, signHarnessSessionToken(user.id), {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });

  await recordAuditLog({
    userId: user.id,
    action: "auth.login",
    entityType: "user",
    entityId: user.id,
  });

  redirect("/dashboard");
}

export async function resetPasswordAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const parsed = resetSchema.safeParse({
    email: formData.get("email"),
  });
  if (!parsed.success) {
    return { status: "error", message: "Please provide a valid email address." };
  }

  const email = parsed.data.email.toLowerCase();
  const { ip } = await getActionRequestMeta();
  const [ipRate, acctRate] = await Promise.all([
    checkRateLimitAsync(`auth:reset:ip:${ip}`, 10, 60_000),
    checkRateLimitAsync(`auth:reset:acct:${ip}:${hashIdentifier(email)}`, 3, 60_000),
  ]);
  if (ipRate.unavailable || acctRate.unavailable) {
    return {
      status: "error",
      message: "Service temporarily unavailable. Try again shortly.",
    };
  }
  if (!ipRate.allowed || !acctRate.allowed) {
    recordSecurityEvent("rate_limit.exceeded", { ip, email, key: "auth:reset" });
    return {
      status: "error",
      message: "Too many reset requests. Please wait a minute.",
    };
  }

  if (isFirebaseConfigured()) {
    try {
      await firebaseSendPasswordResetEmail(email);
    } catch {
      // Do not leak whether email exists
    }
  }

  return {
    status: "success",
    message:
      "If an account matches that email, password reset instructions have been issued.",
  };
}

export async function updatePasswordAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const parsed = updatePasswordSchema.safeParse({
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Invalid password.",
    };
  }

  const user = await getAuthenticatedUser();
  if (!user) {
    return { status: "error", message: "Sign in before updating your password." };
  }

  const rate = await checkRateLimitAsync(`auth:pwupdate:${user.id}`, 5, 60_000);
  if (rate.unavailable) {
    return {
      status: "error",
      message: "Service temporarily unavailable. Try again shortly.",
    };
  }
  if (!rate.allowed) {
    return {
      status: "error",
      message: "Too many password update attempts. Wait a minute.",
    };
  }

  if (isFirebaseConfigured()) {
    const adminAuth = getAdminAuth();
    if (!adminAuth) return { status: "error", message: "Auth unavailable." };
    try {
      await adminAuth.updateUser(user.id, { password: parsed.data.password });
      await adminAuth.revokeRefreshTokens(user.id).catch(() => {});
      await recordAuditLog({
        userId: user.id,
        action: "auth.password_updated",
        entityType: "user",
        entityId: user.id,
      });
    } catch (err) {
      return {
        status: "error",
        message:
          err instanceof Error ? err.message : "Could not update password.",
      };
    }
    redirect("/dashboard");
  }

  const state = loadHarnessState();
  const target = state.users.find((u) => u.id === user.id);
  if (target) {
    const { hash, salt } = hashPassword(parsed.data.password);
    target.passwordHash = hash;
    target.passwordSalt = salt;
    saveHarnessState(state);
    await recordAuditLog({
      userId: user.id,
      action: "auth.password_updated",
      entityType: "user",
      entityId: user.id,
    });
  }
  redirect("/dashboard");
}

export async function signOutAction(): Promise<void> {
  const cookieStore = await cookies();
  const localToken = cookieStore.get(LOCAL_SESSION_COOKIE)?.value;
  const user = await getAuthenticatedUser();

  if (user) {
    await recordAuditLog({
      userId: user.id,
      action: "auth.logout",
      entityType: "user",
      entityId: user.id,
    });
    recordSecurityEvent("auth.logout", { userId: user.id });

    if (isFirebaseConfigured()) {
      const adminAuth = getAdminAuth();
      await adminAuth?.revokeRefreshTokens(user.id).catch(() => {});
    }
  }

  if (localToken && isLocalHarnessAllowed()) {
    revokeHarnessSessionToken(localToken);
  }

  cookieStore.delete(FIREBASE_SESSION_COOKIE);
  cookieStore.delete(LOCAL_SESSION_COOKIE);
  redirect("/login");
}

export async function saveOnboardingAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireAuthenticatedUser();
  const limit = await checkRateLimitAsync(`onboarding:${user.id}`, 20, 60_000);
  if (limit.unavailable) {
    return {
      status: "error",
      message: "Service temporarily unavailable. Please retry in a moment.",
    };
  }
  if (!limit.allowed) {
    return {
      status: "error",
      message: "Too many setup attempts. Please wait a minute and retry.",
    };
  }
  const skip = formData.get("skip") === "1";

  if (skip) {
    await updateOnboardingData(user.id, {
      displayName: sanitizePlainText(
        String(
          formData.get("displayName") ?? user.email.split("@")[0] ?? "User"
        ),
        80
      ),
      currency: APP_CONFIG.defaultCurrency,
      timezone: APP_CONFIG.defaultTimezone,
      monthlyBudgetTargetMinor: 0,
      wakeTimeLocal: "06:30",
      sleepTimeLocal: "22:30",
      enabledModules: { ...APP_CONFIG.defaultEnabledModules },
      onboardingCompleted: true,
    });
    await recordAuditLog({
      userId: user.id,
      action: "onboarding.skipped",
      entityType: "profile",
      entityId: user.id,
    });
    redirect("/dashboard");
  }

  const displayName = sanitizePlainText(
    String(formData.get("displayName") ?? ""),
    80
  );
  const currencyParsed = currencyCodeSchema.safeParse(
    String(formData.get("currency") ?? "INR")
  );
  const timezoneParsed = ianaTimezoneSchema.safeParse(
    String(formData.get("timezone") ?? APP_CONFIG.defaultTimezone)
  );
  const budgetMajorRaw =
    String(formData.get("monthlyBudget") ?? "0").trim() || "0";
  const wakeParsed = hhmmSchema.safeParse(
    String(formData.get("wakeTimeLocal") ?? "06:30")
  );
  const sleepParsed = hhmmSchema.safeParse(
    String(formData.get("sleepTimeLocal") ?? "22:30")
  );

  if (displayName.length < 2) {
    return {
      status: "error",
      message: "Display name must be at least 2 characters.",
    };
  }
  if (!currencyParsed.success) {
    return { status: "error", message: "Select a supported currency code." };
  }
  if (!timezoneParsed.success) {
    return { status: "error", message: "Select a valid IANA timezone." };
  }
  if (!wakeParsed.success || !sleepParsed.success) {
    return {
      status: "error",
      message: "Wake and sleep times must use HH:mm 24-hour format.",
    };
  }

  const currency = currencyParsed.data;
  const timezone = timezoneParsed.data;
  const wakeTimeLocal = wakeParsed.data;
  const sleepTimeLocal = sleepParsed.data;

  let monthlyBudgetTargetMinor = 0;
  try {
    monthlyBudgetTargetMinor = parseMajorToMinor(budgetMajorRaw, currency);
    if (monthlyBudgetTargetMinor < 0) throw new Error("Negative budget");
  } catch {
    return {
      status: "error",
      message: "Enter a valid non-negative budget amount.",
    };
  }

  const enabledModules = {
    finance: formData.get("mod_finance") === "on",
    ration: formData.get("mod_ration") === "on",
    nutrition: formData.get("mod_nutrition") === "on",
    routine: formData.get("mod_routine") === "on",
    habits: formData.get("mod_habits") === "on",
    goals: formData.get("mod_goals") === "on",
    ai: formData.get("mod_ai") === "on",
  };

  await updateOnboardingData(user.id, {
    displayName,
    currency,
    timezone,
    monthlyBudgetTargetMinor,
    wakeTimeLocal,
    sleepTimeLocal,
    enabledModules,
    onboardingCompleted: true,
  });

  await recordAuditLog({
    userId: user.id,
    action: "onboarding.completed",
    entityType: "profile",
    entityId: user.id,
  });

  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function updateSettingsAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireAuthenticatedUser();
  const rate = await checkRateLimitAsync(`settings:update:${user.id}`, 20, 60_000);
  if (rate.unavailable) {
    return {
      status: "error",
      message: "Service temporarily unavailable. Try again shortly.",
    };
  }
  if (!rate.allowed) {
    return { status: "error", message: "Too many updates. Wait a minute." };
  }

  const displayName = sanitizePlainText(
    String(formData.get("displayName") ?? ""),
    80
  );
  const currencyParsed = currencyCodeSchema.safeParse(
    String(formData.get("currency") ?? "INR")
  );
  const timezoneParsed = ianaTimezoneSchema.safeParse(
    String(formData.get("timezone") ?? APP_CONFIG.defaultTimezone)
  );
  const wakeParsed = hhmmSchema.safeParse(
    String(formData.get("wakeTimeLocal") ?? "06:30")
  );
  const sleepParsed = hhmmSchema.safeParse(
    String(formData.get("sleepTimeLocal") ?? "22:30")
  );
  const budgetRaw = String(formData.get("monthlyBudget") ?? "0").trim() || "0";
  const parsedThemeMode = themeModeSchema.safeParse(
    String(formData.get("themeMode") ?? "light").trim()
  );
  const dateFormatParsed = dateFormatSchema.safeParse(
    String(formData.get("dateFormat") ?? "dd MMM yyyy").trim()
  );
  const rawWeekStartsOn = Number(formData.get("weekStartsOn") ?? 1);
  const weekStartsOnParsed = weekStartsOnSchema.safeParse(rawWeekStartsOn);

  if (displayName.length < 2) {
    return {
      status: "error",
      message: "Display name must be at least 2 characters.",
    };
  }
  if (!currencyParsed.success) {
    return { status: "error", message: "Select a supported currency code." };
  }
  if (!timezoneParsed.success) {
    return { status: "error", message: "Select a valid IANA timezone." };
  }
  if (!wakeParsed.success || !sleepParsed.success) {
    return {
      status: "error",
      message: "Wake and sleep times must use HH:mm 24-hour format.",
    };
  }
  if (!parsedThemeMode.success) {
    return { status: "error", message: "Select a valid theme mode." };
  }
  if (!dateFormatParsed.success) {
    return { status: "error", message: "Select a supported date format." };
  }
  if (!weekStartsOnParsed.success) {
    return {
      status: "error",
      message: "Week start day must be between 0 (Sun) and 6 (Sat).",
    };
  }

  const currency = currencyParsed.data;
  const timezone = timezoneParsed.data;
  const wakeTimeLocal = wakeParsed.data;
  const sleepTimeLocal = sleepParsed.data;
  const themeMode = parsedThemeMode.data;
  const compactMode = formData.get("compactMode") === "on";
  const dateFormat = dateFormatParsed.data;
  const weekStartsOn = weekStartsOnParsed.data;

  let monthlyBudgetTargetMinor = 0;
  try {
    monthlyBudgetTargetMinor = parseMajorToMinor(budgetRaw, currency);
    if (monthlyBudgetTargetMinor < 0) throw new Error("Negative budget");
  } catch {
    return { status: "error", message: "Enter a valid budget amount." };
  }

  await updateProfileAndSettingsData(user.id, {
    displayName,
    currency,
    timezone,
    wakeTimeLocal,
    sleepTimeLocal,
    monthlyBudgetTargetMinor,
    enabledModules: {
      finance: formData.get("mod_finance") === "on",
      ration: formData.get("mod_ration") === "on",
      nutrition: formData.get("mod_nutrition") === "on",
      routine: formData.get("mod_routine") === "on",
      habits: formData.get("mod_habits") === "on",
      goals: formData.get("mod_goals") === "on",
      ai: formData.get("mod_ai") === "on",
    },
    themeMode,
    compactMode,
    dateFormat,
    weekStartsOn,
  });

  await recordAuditLog({
    userId: user.id,
    action: "settings.updated",
    entityType: "user_settings",
    entityId: user.id,
  });

  revalidatePath("/", "layout");

  return { status: "success", message: "Preferences and settings saved." };
}

export async function clearAllUserDataAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireAuthenticatedUser();
  const rate = await checkRateLimitAsync(`account:clear:${user.id}`, 5, 60_000);
  if (rate.unavailable) {
    return {
      status: "error",
      message: "Service temporarily unavailable. Try again shortly.",
    };
  }
  if (!rate.allowed) {
    return { status: "error", message: "Too many attempts. Wait a minute." };
  }
  const confirmation = String(formData.get("confirmation") ?? "").trim();

  if (confirmation !== "CLEAR") {
    return {
      status: "error",
      message: 'Type "CLEAR" exactly to confirm wiping all saved data.',
    };
  }

  try {
    await clearAllUserData(user.id);
    revalidatePath("/", "layout");
    return {
      status: "success",
      message:
        "All saved workspace data, history, audit logs, AI connections, and preferences have been cleared. Your account remains signed in.",
    };
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof Error
          ? error.message
          : "Unable to clear saved data right now.",
    };
  }
}

export async function deleteAccountAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireAuthenticatedUser();
  const rate = await checkRateLimitAsync(`account:delete:${user.id}`, 5, 60_000);
  if (rate.unavailable) {
    return {
      status: "error",
      message: "Service temporarily unavailable. Try again shortly.",
    };
  }
  if (!rate.allowed) {
    return { status: "error", message: "Too many attempts. Wait a minute." };
  }
  const confirmation = String(formData.get("confirmation") ?? "").trim();

  if (confirmation !== "DELETE") {
    return {
      status: "error",
      message: 'Type "DELETE" exactly to confirm permanent account removal.',
    };
  }

  try {
    const cookieStore = await cookies();
    const localToken = cookieStore.get(LOCAL_SESSION_COOKIE)?.value;
    await deleteUserAccountData(user.id);
    if (localToken && isLocalHarnessAllowed()) {
      revokeHarnessSessionToken(localToken);
    }
    cookieStore.delete(FIREBASE_SESSION_COOKIE);
    cookieStore.delete(LOCAL_SESSION_COOKIE);
    return {
      status: "success",
      message: "Your account has been permanently deleted.",
    };
  } catch (err) {
    return {
      status: "error",
      message:
        err instanceof Error
          ? err.message
          : "Unable to delete your account right now. Please retry.",
    };
  }
}
