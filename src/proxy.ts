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
  const sessionCookieName = isFirebaseConfigured()
    ? FIREBASE_SESSION_COOKIE
    : LOCAL_SESSION_COOKIE;
  const hasSessionCookie = Boolean(request.cookies.get(sessionCookieName)?.value);

  if (isProtected && !hasSessionCookie) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  if (isAuthPage && hasSessionCookie) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons/|images/).*)"],
};
