import { NextRequest } from "next/server";
import { getPublicEnv } from "@/lib/env";

function isLoopbackHost(host: string): boolean {
  const bare = host.split(":")[0]?.toLowerCase() ?? "";
  return bare === "localhost" || bare === "127.0.0.1" || bare === "::1";
}

function normalizeHttpsHostOrigin(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (
      parsed.protocol !== "https:" ||
      !parsed.hostname ||
      parsed.username ||
      parsed.password
    ) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function getAllowedConfiguredOrigins(host: string | null): Set<string> {
  const allowed = new Set<string>();
  const rawAppUrl = getPublicEnv().appUrl;
  try {
    allowed.add(new URL(rawAppUrl).origin);
  } catch {
    // Ignore malformed appUrl
  }

  const extra = process.env.ALLOWED_ORIGINS?.split(",") ?? [];
  for (const entry of extra) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    try {
      allowed.add(new URL(trimmed).origin);
    } catch {
      // Ignore invalid entries
    }
  }

  const vercelDeploymentOrigin = normalizeHttpsHostOrigin(process.env.VERCEL_URL);
  if (vercelDeploymentOrigin) {
    allowed.add(vercelDeploymentOrigin);
  }

  if (process.env.VERCEL_ENV === "production") {
    const productionOrigin = normalizeHttpsHostOrigin(
      process.env.VERCEL_PROJECT_PRODUCTION_URL
    );
    if (productionOrigin) {
      allowed.add(productionOrigin);
    }
  } else {
    const branchOrigin = normalizeHttpsHostOrigin(process.env.VERCEL_BRANCH_URL);
    if (branchOrigin) {
      allowed.add(branchOrigin);
    }
  }

  // Permit loopback origins only when host itself is loopback AND we are not in deployed production
  if (
    host &&
    isLoopbackHost(host) &&
    process.env.VERCEL_ENV !== "production"
  ) {
    allowed.add(`http://${host}`);
    allowed.add(`https://${host}`);
  }

  return allowed;
}

/**
 * Validates same-origin CSRF constraints for state-changing /api/* mutations (FIX-009 / SEC-009).
 * Uses strictly configured origins (never trusting arbitrary `Host` headers in production).
 */
export function verifySameOriginRequest(request: NextRequest): boolean {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return true;
  }

  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  const secFetchSite = request.headers.get("sec-fetch-site");
  const host = request.headers.get("host");
  const allowedOrigins = getAllowedConfiguredOrigins(host);

  if (origin) {
    return allowedOrigins.has(origin);
  }

  if (referer) {
    try {
      const refOrigin = new URL(referer).origin;
      return allowedOrigins.has(refOrigin);
    } catch {
      return false;
    }
  }

  // If browser explicitly marks request as cross-site, reject.
  if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
    return false;
  }

  // Requests without Origin/Referer/cross-site markers (e.g. non-browser API tests/curl)
  // are still protected by SameSite=Lax HTTP-only session cookies and server auth.
  return true;
}
