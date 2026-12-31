import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  FIREBASE_SESSION_COOKIE,
  LOCAL_SESSION_COOKIE,
} from "@/lib/constants";
import { isFirebaseConfigured, isLocalHarnessAllowed } from "@/lib/env";
import { getAdminAuth } from "@/lib/firebase/admin";
import { recordSecurityEvent } from "@/lib/security/audit";
import {
  loadHarnessState,
  verifyHarnessSessionToken,
} from "@/services/database/harness";
import type { AuthUserSummary } from "@/types/database";

export { FIREBASE_SESSION_COOKIE, LOCAL_SESSION_COOKIE };

export async function getAuthenticatedUser(): Promise<AuthUserSummary | null> {
  const cookieStore = await cookies();

  if (isFirebaseConfigured()) {
    const sessionCookie = cookieStore.get(FIREBASE_SESSION_COOKIE)?.value;
    if (!sessionCookie) return null;

    try {
      const adminAuth = getAdminAuth();
      if (!adminAuth) return null;

      const decoded = await adminAuth.verifySessionCookie(sessionCookie, true);
      return {
        id: decoded.uid,
        email: decoded.email ?? "",
        emailVerified: Boolean(decoded.email_verified),
      };
    } catch {
      recordSecurityEvent("auth.session_invalid", { reason: "firebase_verify_failed" });
      return null;
    }
  }

  if (!isLocalHarnessAllowed()) {
    return null;
  }

  const token = cookieStore.get(LOCAL_SESSION_COOKIE)?.value;
  if (!token) return null;

  const userId = verifyHarnessSessionToken(token);
  if (!userId) {
    recordSecurityEvent("auth.session_invalid", { reason: "harness_verify_failed" });
    return null;
  }

  const state = loadHarnessState();
  const found = state.users.find((u) => u.id === userId);
  if (!found) return null;

  return {
    id: found.id,
    email: found.email,
    emailVerified: found.emailVerified,
  };
}

export async function requireAuthenticatedUser(): Promise<AuthUserSummary> {
  const user = await getAuthenticatedUser();
  if (!user) {
    const cookieStore = await cookies();
    const hasStaleCookie = Boolean(
      cookieStore.get(FIREBASE_SESSION_COOKIE)?.value ||
        cookieStore.get(LOCAL_SESSION_COOKIE)?.value
    );
    redirect(hasStaleCookie ? "/login?expired=1" : "/login");
  }
  return user;
}
