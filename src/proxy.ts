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
  "/life",
  "/profile",
  "/settings",
];

function buildContentSecurityPolicy(nonce: string): string {
  const isDev = process.env.NODE_ENV !== "production";
  // Q1 decision: restrict Vercel Live / Toolbar origins to development and preview only.
  const allowVercelLive = isDev || process.env.VERCEL_ENV === "preview";

  const rawAuthDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim() ?? "";
  const customAuthOrigin =
    rawAuthDomain &&
    !rawAuthDomain.includes("your-project-id") &&
    /^[a-zA-Z0-9.-]+$/.test(rawAuthDomain)
      ? `https://${rawAuthDomain}`
      : "";

  const scriptSrc = [
    "'self'",
    `'nonce-${nonce}'`,
    "'strict-dynamic'",
    ...(isDev ? ["'unsafe-eval'"] : []),
    "https://www.googletagmanager.com",
    "https://apis.google.com",
    "https://www.gstatic.com",
    ...(allowVercelLive ? ["https://vercel.live"] : []),
  ].join(" ");

  const styleSrc = [
    "'self'",
    "'unsafe-inline'", // Required for React/Tailwind inline style attributes; scripts strictly use nonces.
    ...(allowVercelLive ? ["https://vercel.live"] : []),
  ].join(" ");

  const imgSrc = [
    "'self'",
    "data:",
    "blob:",
    "https://firebasestorage.googleapis.com",
    "https://storage.googleapis.com",
    "https://*.google-analytics.com",
    "https://www.googletagmanager.com",
    "https://*.googleusercontent.com",
    ...(allowVercelLive ? ["https://vercel.live", "https://vercel.com"] : []),
  ].join(" ");

  const fontSrc = [
    "'self'",
    "data:",
    ...(allowVercelLive
      ? ["https://vercel.live", "https://assets.vercel.com"]
      : []),
  ].join(" ");

  const connectSrc = [
    "'self'",
    "https://identitytoolkit.googleapis.com",
    "https://securetoken.googleapis.com",
    "https://*.googleapis.com",
    "https://*.firebaseio.com",
    "https://firebasestorage.googleapis.com",
    "https://*.google-analytics.com",
    "https://analytics.google.com",
    "https://www.googletagmanager.com",
    "https://apis.google.com",
    "https://www.gstatic.com",
    "https://accounts.google.com",
    ...(allowVercelLive
      ? [
          "https://vercel.live",
          "https://*.pusher.com",
          "wss://*.pusher.com",
        ]
      : []),
  ].join(" ");

  const frameSrc = [
    "'self'",
    "https://*.firebaseapp.com",
    "https://*.web.app",
    "https://accounts.google.com",
    ...(allowVercelLive ? ["https://vercel.live"] : []),
    customAuthOrigin,
  ]
    .filter(Boolean)
    .join(" ");

  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    `style-src ${styleSrc}`,
    `img-src ${imgSrc}`,
    `font-src ${fontSrc}`,
    `connect-src ${connectSrc}`,
    `frame-src ${frameSrc}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

function applySecurityHeaders(response: NextResponse, csp: string): NextResponse {
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()"
  );
  if (
    process.env.VERCEL_ENV === "production" ||
    process.env.FORCE_HSTS === "1"
  ) {
    response.headers.set(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains"
    );
  }
  return response;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api/") ||
    pathname === "/sw.js" ||
    pathname === "/manifest.json" ||
    pathname === "/favicon.ico"
  ) {
    const passThrough = NextResponse.next();
    if (
      process.env.VERCEL_ENV === "production" ||
      process.env.FORCE_HSTS === "1"
    ) {
      passThrough.headers.set(
        "Strict-Transport-Security",
        "max-age=31536000; includeSubDomains"
      );
    }
    return passThrough;
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildContentSecurityPolicy(nonce);

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  // Proxy only checks cookie presence to fast-path unauthenticated protected requests.
  // It NEVER redirects auth routes (/login, /signup, /reset-password) -> /dashboard
  // based on cookie presence alone, preventing stale-cookie ERR_TOO_MANY_REDIRECTS loops.
  // Verified-user redirects happen inside Server Components via getAuthenticatedUser().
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
    return applySecurityHeaders(NextResponse.redirect(loginUrl), csp);
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
  return applySecurityHeaders(response, csp);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons/|images/).*)"],
};
