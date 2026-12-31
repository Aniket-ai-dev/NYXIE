// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FIREBASE_SESSION_COOKIE } from "@/lib/constants";
import {
  checkRateLimit,
  clearRateLimitBuckets,
  setRateLimitStoreForTest,
} from "@/lib/security/rate-limit";

const mockIsFirebaseConfigured = vi.fn(() => true);
const mockVerifyIdToken = vi.fn();
const mockCreateSessionCookie = vi.fn();
const mockEnsureIdentity = vi.fn();
const mockRecordAuditLog = vi.fn();

vi.mock("@/lib/env", () => ({
  getPublicEnv: () => ({
    firebaseApiKey: "test-key",
    firebaseAuthDomain: "test.firebaseapp.com",
    firebaseProjectId: "test-project",
    firebaseStorageBucket: "",
    firebaseMessagingSenderId: "",
    firebaseAppId: "",
    firebaseMeasurementId: "",
    appUrl: "http://localhost:3000",
    vapidPublicKey: "",
  }),
  isFirebaseConfigured: () => mockIsFirebaseConfigured(),
  isLocalHarnessAllowed: () => false,
}));

vi.mock("@/lib/firebase/admin", () => ({
  getAdminAuth: () =>
    mockIsFirebaseConfigured()
      ? {
          verifyIdToken: mockVerifyIdToken,
          createSessionCookie: mockCreateSessionCookie,
        }
      : null,
}));

vi.mock("@/services/database/identity", () => ({
  ensureFirebaseUserIdentity: (...args: unknown[]) =>
    mockEnsureIdentity(...args),
}));

vi.mock("@/lib/security/audit", () => ({
  recordAuditLog: (...args: unknown[]) => mockRecordAuditLog(...args),
  recordSecurityEvent: vi.fn(),
  hashIdentifier: (v: string) => v.slice(0, 16),
}));

import { POST as postAuthSession } from "@/app/api/auth/session/route";

describe("POST /api/auth/session integration", () => {
  beforeEach(() => {
    clearRateLimitBuckets();
    setRateLimitStoreForTest({
      hit: async (key, limit, windowMs) => checkRateLimit(key, limit, windowMs),
    });
    mockIsFirebaseConfigured.mockReturnValue(true);
    mockVerifyIdToken.mockReset();
    mockCreateSessionCookie.mockReset();
    mockEnsureIdentity.mockReset();
    mockRecordAuditLog.mockReset();
  });

  it("blocks cross-origin CSRF and invalid payloads", async () => {
    const csrfRes = await postAuthSession(
      new NextRequest("http://localhost:3000/api/auth/session", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          host: "localhost:3000",
          origin: "https://evil.example.com",
        },
        body: JSON.stringify({ idToken: "a".repeat(32) }),
      })
    );
    expect(csrfRes.status).toBe(403);

    const badJsonRes = await postAuthSession(
      new NextRequest("http://localhost:3000/api/auth/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{not-json",
      })
    );
    expect(badJsonRes.status).toBe(400);

    const shortTokenRes = await postAuthSession(
      new NextRequest("http://localhost:3000/api/auth/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idToken: "short" }),
      })
    );
    expect(shortTokenRes.status).toBe(422);
  });

  it("returns 503 when Firebase Auth is unavailable", async () => {
    mockIsFirebaseConfigured.mockReturnValue(false);
    const res = await postAuthSession(
      new NextRequest("http://localhost:3000/api/auth/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idToken: "valid-token-placeholder-0123456789" }),
      })
    );
    expect(res.status).toBe(503);
  });

  it("rejects invalid or stale ID tokens with 401", async () => {
    mockVerifyIdToken.mockRejectedValueOnce(new Error("invalid token"));
    const invalidRes = await postAuthSession(
      new NextRequest("http://localhost:3000/api/auth/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idToken: "invalid-token-placeholder-012345" }),
      })
    );
    expect(invalidRes.status).toBe(401);

    mockVerifyIdToken.mockResolvedValueOnce({
      uid: "google-uid-stale",
      email: "stale@gmail.com",
      auth_time: Math.floor(Date.now() / 1000) - 3600,
    });
    const staleRes = await postAuthSession(
      new NextRequest("http://localhost:3000/api/auth/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idToken: "stale-token-placeholder-0123456" }),
      })
    );
    expect(staleRes.status).toBe(401);
  });

  it("mints HttpOnly __session cookie and routes new vs returning Google users", async () => {
    const freshAuthTime = Math.floor(Date.now() / 1000) - 5;

    mockVerifyIdToken.mockResolvedValueOnce({
      uid: "google-uid-new",
      email: "new.user@gmail.com",
      name: "Aditi Verma",
      picture: "https://lh3.googleusercontent.com/a/avatar-new",
      auth_time: freshAuthTime,
      firebase: { sign_in_provider: "google.com" },
    });
    mockEnsureIdentity.mockResolvedValueOnce({
      isNewUser: true,
      onboardingCompleted: false,
    });
    mockCreateSessionCookie.mockResolvedValueOnce("signed-session-cookie-new");

    const newRes = await postAuthSession(
      new NextRequest("http://localhost:3000/api/auth/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idToken: "fresh-google-id-token-0123456789" }),
      })
    );
    expect(newRes.status).toBe(200);
    const newJson = (await newRes.json()) as {
      ok: boolean;
      isNewUser: boolean;
      redirectTo: string;
    };
    expect(newJson).toEqual({
      ok: true,
      isNewUser: true,
      redirectTo: "/onboarding",
    });
    expect(mockEnsureIdentity).toHaveBeenCalledWith(
      "google-uid-new",
      "Aditi Verma",
      "https://lh3.googleusercontent.com/a/avatar-new"
    );
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "google-uid-new",
        action: "auth.signup",
        metadata: { provider: "google.com" },
      })
    );
    const cookieVal = newRes.cookies.get(FIREBASE_SESSION_COOKIE);
    expect(cookieVal?.value).toBe("signed-session-cookie-new");
    expect(cookieVal?.httpOnly).toBe(true);

    // Returning user with completed onboarding redirects to /dashboard
    mockVerifyIdToken.mockResolvedValueOnce({
      uid: "google-uid-existing",
      email: "returning@gmail.com",
      name: "Rohan Mehta",
      picture: "https://lh3.googleusercontent.com/a/avatar-ret",
      auth_time: freshAuthTime,
      firebase: { sign_in_provider: "google.com" },
    });
    mockEnsureIdentity.mockResolvedValueOnce({
      isNewUser: false,
      onboardingCompleted: true,
    });
    mockCreateSessionCookie.mockResolvedValueOnce("signed-session-cookie-ret");

    const retRes = await postAuthSession(
      new NextRequest("http://localhost:3000/api/auth/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idToken: "returning-google-token-012345678" }),
      })
    );
    expect(retRes.status).toBe(200);
    const retJson = (await retRes.json()) as {
      ok: boolean;
      isNewUser: boolean;
      redirectTo: string;
    };
    expect(retJson).toEqual({
      ok: true,
      isNewUser: false,
      redirectTo: "/dashboard",
    });
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "google-uid-existing",
        action: "auth.login",
      })
    );
  });

  it("enforces rate limiting on repeated session exchange calls", async () => {
    for (let i = 0; i < 20; i++) {
      const res = await postAuthSession(
        new NextRequest("http://localhost:3000/api/auth/session", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-forwarded-for": "198.51.100.42",
          },
          body: JSON.stringify({ idToken: "bad" }),
        })
      );
      expect(res.status).toBe(422);
    }

    const throttled = await postAuthSession(
      new NextRequest("http://localhost:3000/api/auth/session", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "198.51.100.42",
        },
        body: JSON.stringify({ idToken: "bad" }),
      })
    );
    expect(throttled.status).toBe(429);
  });

  it("fails closed with 503 when rate limiter backend throws in Firebase mode", async () => {
    setRateLimitStoreForTest({
      hit: async () => {
        throw new Error("backend unavailable");
      },
    });
    const res = await postAuthSession(
      new NextRequest("http://localhost:3000/api/auth/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idToken: "valid-token-placeholder-0123456789" }),
      })
    );
    expect(res.status).toBe(503);
  });
});
