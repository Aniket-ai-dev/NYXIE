import { NextResponse, type NextRequest } from "next/server";
import {
  FIREBASE_SESSION_COOKIE,
  LOCAL_SESSION_COOKIE,
} from "@/lib/constants";
import { isFirebaseConfigured } from "@/lib/env";

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/onboarding",
  "/finance",
  "/ration",
  "/nutrition",
  "/routines",
  "/tasks",
  "/calendar",
  "/reminders",
  "/notifications",
  "/habits",
  "/goals",
  "/assistant",
  "/profile",
  "/settings",
];

const AUTH_ROUTES = ["/login", "/signup", "/reset-password"];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api/") ||
    pathname === "/sw.js" ||
    pathname === "/manifest.json" ||
    pathname === "/favicon.ico"
  ) {
    return NextResponse.next();
  }

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
  const isAuthPage = AUTH_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`)
  );

  // Full cryptographic verifySessionCookie happens in getAuthenticatedUser() on Node server routes/RSCs.
  // Proxy checks session cookie presence cleanly without pulling firebase-admin into Edge/Proxy bundles.
  let hasSessionCookie = false;
  try {
    const sessionCookieName = isFirebaseConfigured()
      ? FIREBASE_SESSION_COOKIE
      : LOCAL_SESSION_COOKIE;
    hasSessionCookie = Boolean(request.cookies.get(sessionCookieName)?.value);
  } catch {
    hasSessionCookie = false;
  }

  if (isProtected && !hasSessionCookie) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    return NextResponse.redirect(loginUrl);
  }
  if (isAuthPage && hasSessionCookie) {
    const dashboardUrl = request.nextUrl.clone();
    dashboardUrl.pathname = "/dashboard";
    dashboardUrl.search = "";
    return NextResponse.redirect(dashboardUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons/|images/).*)"],
};
