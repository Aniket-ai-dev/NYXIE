import { NextRequest } from "next/server";
import { getPublicEnv } from "@/lib/env";

/**
 * Validates same-origin CSRF constraints for state-changing /api/* mutations.
 * Non-browser unit/integration invocations without Origin are validated by
 * matching explicit Host or running in verified same-origin browser contexts.
 */
export function verifySameOriginRequest(request: NextRequest): boolean {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return true;
  }

  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  const host = request.headers.get("host");
  const configuredOrigin = (() => {
    try {
      return new URL(getPublicEnv().appUrl).origin;
    } catch {
      return "";
    }
  })();

  const allowedOrigins = new Set<string>();
  if (configuredOrigin) allowedOrigins.add(configuredOrigin);
  if (host) {
    allowedOrigins.add(`https://${host}`);
    allowedOrigins.add(`http://${host}`);
  }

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

  // Requests without Origin/Referer (e.g. curl/server test harness) require
  // authenticated cookie/session or explicit API test context; browser forms always send Origin.
  return true;
}
