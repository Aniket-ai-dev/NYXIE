import { NextRequest } from "next/server";
import { verifySameOriginRequest } from "@/lib/security/csrf";
import { checkRateLimit } from "@/lib/security/rate-limit";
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
    throw new AppHttpError("Cross-origin request blocked.", 403, "CSRF_FORBIDDEN");
  }

  const user = await getAuthenticatedUser();
  if (!user) {
    throw new AppHttpError("Authentication required.", 401, "UNAUTHORIZED");
  }

  if (options?.rateLimitKey) {
    const rate = checkRateLimit(
      `${options.rateLimitKey}:${user.id}`,
      options.limit ?? 60,
      options.windowMs ?? 60_000
    );
    if (!rate.allowed) {
      throw new AppHttpError(
        "Rate limit exceeded. Try again shortly.",
        429,
        "RATE_LIMITED"
      );
    }
  }

  const rawKey = request.headers.get("idempotency-key")?.trim();
  const idempotencyKey =
    rawKey && rawKey.length > 0 && rawKey.length <= 128 ? rawKey : null;

  return { user, idempotencyKey };
}
