import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  FIREBASE_SESSION_COOKIE,
  LOCAL_SESSION_COOKIE,
} from "@/lib/constants";
import { isLocalHarnessAllowed } from "@/lib/env";
import { requireApiContext } from "@/lib/security/api-guard";
import { recordSecurityEvent } from "@/lib/security/audit";
import { AppHttpError, toSafeErrorResponse } from "@/lib/security/sanitize";
import { revokeHarnessSessionToken } from "@/services/database/harness";
import { deleteUserAccountData } from "@/services/database/identity";

const deleteAccountSchema = z.object({
  confirmation: z.literal("DELETE", {
    message: 'Type "DELETE" exactly to confirm permanent account removal.',
  }),
});

function isHttpsRequest(request: NextRequest): boolean {
  const proto = request.headers.get("x-forwarded-proto");
  if (proto) return proto.split(",")[0]?.trim() === "https";
  return new URL(request.url).protocol === "https:";
}

/**
 * Race-free permanent account deletion endpoint (Mandatory D).
 * Only deletes cookies and returns 200 AFTER server-side deletion succeeds.
 * Does not trigger an automatic Server Action RSC re-render of /profile -> /login.
 */
export async function DELETE(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request, {
      rateLimitKey: "account:delete",
      limit: 5,
      windowMs: 60_000,
    });

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new AppHttpError("Invalid JSON payload.", 400, "INVALID_JSON");
    }
    deleteAccountSchema.parse(body);

    const localToken = request.cookies.get(LOCAL_SESSION_COOKIE)?.value;
    await deleteUserAccountData(user.id);
    if (localToken && isLocalHarnessAllowed()) {
      revokeHarnessSessionToken(localToken);
    }
    recordSecurityEvent("auth.logout", {
      userId: user.id,
      reason: "account_deleted",
    });

    const secureCookie =
      isHttpsRequest(request) || process.env.VERCEL_ENV === "production";
    const response = NextResponse.json({
      deleted: true,
      message: "Your account has been permanently deleted.",
    });
    response.cookies.set(FIREBASE_SESSION_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: secureCookie,
      path: "/",
      maxAge: 0,
    });
    response.cookies.set(LOCAL_SESSION_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: secureCookie,
      path: "/",
      maxAge: 0,
    });
    return response;
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
