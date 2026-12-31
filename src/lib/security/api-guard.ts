import { NextRequest } from "next/server";
import { recordSecurityEvent } from "@/lib/security/audit";
import { getTrustedClientIp } from "@/lib/security/client-ip";
import { verifySameOriginRequest } from "@/lib/security/csrf";
import { checkRateLimitAsync } from "@/lib/security/rate-limit";
import { AppHttpError } from "@/lib/security/sanitize";
import { getAuthenticatedUser } from "@/services/auth/session";
import type { AuthUserSummary } from "@/types/database";

export async function requireApiContext(
  request: NextRequest,
  options?: { rateLimitKey?: string; limit?: number; windowMs?: number }
): Promise<{
  user: AuthUserSummary;
  idempotencyKey: string | null;
}> {
  if (!verifySameOriginRequest(request)) {
    recordSecurityEvent("csrf.blocked", {
      method: request.method,
      path: new URL(request.url).pathname,
      ip: getTrustedClientIp(request),
    });
    throw new AppHttpError("Cross-origin request blocked.", 403, "CSRF_FORBIDDEN");
  }

  const user = await getAuthenticatedUser();
  if (!user) {
    throw new AppHttpError("Authentication required.", 401, "UNAUTHORIZED");
  }

  const pathname = new URL(request.url).pathname;
  const isRead =
    request.method === "GET" ||
    request.method === "HEAD" ||
    request.method === "OPTIONS";
  const effectiveKey =
    options?.rateLimitKey ?? `api:${request.method.toLowerCase()}:${pathname}`;
  const effectiveLimit = options?.limit ?? (isRead ? 120 : 60);
  const effectiveWindowMs = options?.windowMs ?? 60_000;

  const rate = await checkRateLimitAsync(
    `${effectiveKey}:${user.id}`,
    effectiveLimit,
    effectiveWindowMs
  );
  if (rate.unavailable) {
    throw new AppHttpError(
      "Service temporarily unavailable.",
      503,
      "RATE_LIMIT_UNAVAILABLE"
    );
  }
  if (!rate.allowed) {
    recordSecurityEvent("rate_limit.exceeded", {
      key: effectiveKey,
      userId: user.id,
      ip: getTrustedClientIp(request),
    });
    throw new AppHttpError(
      "Rate limit exceeded. Try again shortly.",
      429,
      "RATE_LIMITED",
      rate.retryAfterSeconds
    );
  }

  const rawKey = request.headers.get("idempotency-key")?.trim();
  const idempotencyKey =
    rawKey && rawKey.length > 0 && rawKey.length <= 128 ? rawKey : null;

  return { user, idempotencyKey };
}
