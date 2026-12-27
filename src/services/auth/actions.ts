"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { APP_CONFIG } from "@/lib/config";
import { isValidIanaTimezone } from "@/lib/date";
import { isFirebaseConfigured, isLocalHarnessAllowed } from "@/lib/env";
import { getAdminAuth } from "@/lib/firebase/admin";
import {
  firebaseSendEmailVerification,
  firebaseSendPasswordResetEmail,
  firebaseSignInWithEmail,
  firebaseSignUpWithEmail,
} from "@/lib/firebase/auth-rest";
import { parseMajorToMinor } from "@/lib/money";
import { recordAuditLog } from "@/lib/security/audit";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { sanitizePlainText } from "@/lib/security/sanitize";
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
  const rate = checkRateLimit(`auth:signup:${email}`, 10, 60_000);
  if (!rate.allowed) {
    return {
      status: "error",
      message: "Too many attempts. Please wait a minute.",
    };
  }

  const displayName = sanitizePlainText(parsed.data.displayName, 80);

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
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: SESSION_DURATION_MS / 1000,
      });

      await recordAuditLog({
        userId: created.uid,
        action: "auth.signup",
        entityType: "user",
        entityId: created.uid,
      });
    } catch (err) {
      return {
        status: "error",
        message: err instanceof Error ? err.message : "Could not create account.",
      };
    }

    redirect("/onboarding");
  }

  if (!isLocalHarnessAllowed()) {
    return { status: "error", message: "Firebase configuration is required." };
  }

  const state = loadHarnessState();
  if (state.users.some((u) => u.email.toLowerCase() === email)) {
    return {
      status: "error",
      message: "An account with this email already exists.",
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
  const rate = checkRateLimit(`auth:signin:${email}`, 15, 60_000);
  if (!rate.allowed) {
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
        secure: process.env.NODE_ENV === "production",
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
    return { status: "error", message: "Invalid email or password." };
  }

  const cookieStore = await cookies();
  cookieStore.set(LOCAL_SESSION_COOKIE, signHarnessSessionToken(user.id), {
    httpOnly: true,
    sameSite: "lax",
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

  if (isFirebaseConfigured()) {
    try {
      await firebaseSendPasswordResetEmail(parsed.data.email);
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

  if (isFirebaseConfigured()) {
    const adminAuth = getAdminAuth();
    if (!adminAuth) return { status: "error", message: "Auth unavailable." };
    try {
      await adminAuth.updateUser(user.id, { password: parsed.data.password });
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
  const user = await getAuthenticatedUser();
  if (user) {
    await recordAuditLog({
      userId: user.id,
      action: "auth.logout",
      entityType: "user",
      entityId: user.id,
    });

    if (isFirebaseConfigured()) {
      const adminAuth = getAdminAuth();
      await adminAuth?.revokeRefreshTokens(user.id).catch(() => {});
    }
  }

  const cookieStore = await cookies();
  cookieStore.delete(FIREBASE_SESSION_COOKIE);
  cookieStore.delete(LOCAL_SESSION_COOKIE);
  redirect("/login");
}

export async function saveOnboardingAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireAuthenticatedUser();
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
  const currency = String(formData.get("currency") ?? "INR").toUpperCase();
  const timezone = String(
    formData.get("timezone") ?? APP_CONFIG.defaultTimezone
  ).trim();
  const budgetMajorRaw =
    String(formData.get("monthlyBudget") ?? "0").trim() || "0";
  const wakeTimeLocal = String(formData.get("wakeTimeLocal") ?? "06:30");
  const sleepTimeLocal = String(formData.get("sleepTimeLocal") ?? "22:30");

  if (displayName.length < 2) {
    return {
      status: "error",
      message: "Display name must be at least 2 characters.",
    };
  }
  if (!isValidIanaTimezone(timezone)) {
    return { status: "error", message: "Select a valid IANA timezone." };
  }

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

const themeModeSchema = z.enum(["light", "dark", "high_contrast"]);

export async function updateSettingsAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const user = await requireAuthenticatedUser();

  const displayName = sanitizePlainText(
    String(formData.get("displayName") ?? ""),
    80
  );
  const currency = String(formData.get("currency") ?? "INR").toUpperCase();
  const timezone = String(
    formData.get("timezone") ?? APP_CONFIG.defaultTimezone
  ).trim();
  const wakeTimeLocal = String(formData.get("wakeTimeLocal") ?? "06:30");
  const sleepTimeLocal = String(formData.get("sleepTimeLocal") ?? "22:30");
  const budgetRaw = String(formData.get("monthlyBudget") ?? "0").trim() || "0";
  const parsedThemeMode = themeModeSchema.safeParse(
    String(formData.get("themeMode") ?? "light").trim()
  );
  if (!parsedThemeMode.success) {
    return { status: "error", message: "Select a valid theme mode." };
  }
  const themeMode = parsedThemeMode.data;
  const compactMode = formData.get("compactMode") === "on";
  const dateFormat = String(formData.get("dateFormat") ?? "dd MMM yyyy");
  const weekStartsOn = Number(formData.get("weekStartsOn") ?? 1);

  if (displayName.length < 2) {
    return {
      status: "error",
      message: "Display name must be at least 2 characters.",
    };
  }
  if (!isValidIanaTimezone(timezone)) {
    return { status: "error", message: "Select a valid IANA timezone." };
  }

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
    weekStartsOn: Number.isInteger(weekStartsOn) ? weekStartsOn : 1,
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
  const confirmation = String(formData.get("confirmation") ?? "").trim();

  if (confirmation !== "DELETE") {
    return {
      status: "error",
      message: 'Type "DELETE" exactly to confirm permanent account removal.',
    };
  }

  await deleteUserAccountData(user.id);
  const cookieStore = await cookies();
  cookieStore.delete(FIREBASE_SESSION_COOKIE);
  cookieStore.delete(LOCAL_SESSION_COOKIE);
  redirect("/");
}
