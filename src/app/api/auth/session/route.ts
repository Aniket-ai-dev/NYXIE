import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  FIREBASE_SESSION_COOKIE,
  SESSION_DURATION_MS,
} from "@/lib/constants";
import { isFirebaseConfigured } from "@/lib/env";
import { getAdminAuth } from "@/lib/firebase/admin";
import { recordAuditLog } from "@/lib/security/audit";
import { verifySameOriginRequest } from "@/lib/security/csrf";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
  AppHttpError,
  sanitizePlainText,
  toSafeErrorResponse,
} from "@/lib/security/sanitize";
import { ensureFirebaseUserIdentity } from "@/services/database/identity";

const MAX_AUTH_AGE_SECONDS = 15 * 60;

const sessionBodySchema = z.object({
  idToken: z.string().trim().min(20).max(8192),
});

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  return realIp || "local";
}

export async function POST(request: NextRequest) {
  try {
    if (!verifySameOriginRequest(request)) {
      throw new AppHttpError(
        "Cross-origin request blocked.",
        403,
        "CSRF_FORBIDDEN"
      );
    }

    const clientIp = getClientIp(request);
    const rate = checkRateLimit(`auth:session:${clientIp}`, 20, 60_000);
    if (!rate.allowed) {
      throw new AppHttpError(
        "Too many authentication attempts. Try again shortly.",
        429,
        "RATE_LIMITED"
      );
    }

    if (!isFirebaseConfigured()) {
      throw new AppHttpError(
        "Google Sign-In requires Firebase configuration.",
        503,
        "FIREBASE_UNAVAILABLE"
      );
    }

    const adminAuth = getAdminAuth();
    if (!adminAuth) {
      throw new AppHttpError(
        "Firebase Auth unavailable.",
        503,
        "FIREBASE_UNAVAILABLE"
      );
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw new AppHttpError("Invalid JSON payload.", 400, "INVALID_JSON");
    }

    const parsed = sessionBodySchema.parse(rawBody);

    const decoded = await adminAuth
      .verifyIdToken(parsed.idToken, true)
      .catch(() => null);
    if (!decoded) {
      throw new AppHttpError(
        "Invalid or expired authentication token.",
        401,
        "INVALID_AUTH_TOKEN"
      );
    }

    const nowSeconds = Math.floor(Date.now() / 1000);
    if (
      typeof decoded.auth_time !== "number" ||
      nowSeconds - decoded.auth_time > MAX_AUTH_AGE_SECONDS
    ) {
      throw new AppHttpError(
        "Recent sign-in required. Please sign in again.",
        401,
        "STALE_AUTH_TOKEN"
      );
    }

    const email = typeof decoded.email === "string" ? decoded.email : "";
    const fallbackName = email.includes("@")
      ? email.split("@")[0] ?? "NYXIE User"
      : "NYXIE User";
    const rawName =
      typeof decoded.name === "string" && decoded.name.trim()
        ? decoded.name
        : fallbackName;
    const displayName = sanitizePlainText(rawName, 80) || "NYXIE User";
    const avatarUrl =
      typeof decoded.picture === "string" ? decoded.picture : null;
    const provider =
      decoded.firebase?.sign_in_provider ?? "google.com";

    const { isNewUser, onboardingCompleted } =
      await ensureFirebaseUserIdentity(decoded.uid, displayName, avatarUrl);

    const sessionCookie = await adminAuth.createSessionCookie(parsed.idToken, {
      expiresIn: SESSION_DURATION_MS,
    });

    await recordAuditLog({
      userId: decoded.uid,
      action: isNewUser ? "auth.signup" : "auth.login",
      entityType: "user",
      entityId: decoded.uid,
      metadata: { provider },
    });

    const redirectTo = onboardingCompleted ? "/dashboard" : "/onboarding";
    const response = NextResponse.json({
      ok: true,
      isNewUser,
      redirectTo,
    });

    response.cookies.set(FIREBASE_SESSION_COOKIE, sessionCookie, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SESSION_DURATION_MS / 1000,
    });

    return response;
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
