// @vitest-environment node
import { createRequire } from "node:module";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getServerEnv, isFirebaseConfigured } from "@/lib/env";
import { getAdminAuth } from "@/lib/firebase/admin";
import { proxy } from "@/proxy";
import { getAuthenticatedUser } from "@/services/auth/session";

const require = createRequire(import.meta.url);

const mockCookieStore = {
  get: vi.fn(),
};

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => mockCookieStore),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("Vercel production resilience (env, Firebase Admin, proxy, session)", () => {
  it("strips surrounding quotes and normalizes escaped newlines in FIREBASE_PRIVATE_KEY", () => {
    vi.stubEnv("VITEST", "");
    vi.stubEnv("NEXT_PUBLIC_FIREBASE_API_KEY", '"AIzaTestKey1234567890"');
    vi.stubEnv("NEXT_PUBLIC_FIREBASE_PROJECT_ID", '"nyxie-test"');
    vi.stubEnv("FIREBASE_PROJECT_ID", '"nyxie-test"');
    vi.stubEnv(
      "FIREBASE_CLIENT_EMAIL",
      '"firebase-adminsdk@nyxie-test.iam.gserviceaccount.com"'
    );
    vi.stubEnv(
      "FIREBASE_PRIVATE_KEY",
      '"-----BEGIN PRIVATE KEY-----\\\\nLINE1\\\\nLINE2\\\\n-----END PRIVATE KEY-----\\\\n"'
    );
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");

    const env = getServerEnv();
    expect(env.firebaseApiKey).toBe("AIzaTestKey1234567890");
    expect(env.firebaseProjectId).toBe("nyxie-test");
    expect(env.firebasePrivateKey).toBe(
      "-----BEGIN PRIVATE KEY-----\nLINE1\nLINE2\n-----END PRIVATE KEY-----\n"
    );
    expect(env.appUrl).toBe("http://localhost:3000");
    expect(isFirebaseConfigured()).toBe(true);
  });

  it("returns null instead of throwing 500 when Firebase Admin credentials are malformed", async () => {
    vi.stubEnv("VITEST", "");
    vi.stubEnv("NEXT_PUBLIC_FIREBASE_API_KEY", "AIzaTestKey1234567890");
    vi.stubEnv("NEXT_PUBLIC_FIREBASE_PROJECT_ID", "nyxie-test");
    vi.stubEnv("FIREBASE_PROJECT_ID", "nyxie-test");
    vi.stubEnv(
      "FIREBASE_CLIENT_EMAIL",
      "firebase-adminsdk@nyxie-test.iam.gserviceaccount.com"
    );
    vi.stubEnv("FIREBASE_PRIVATE_KEY", "malformed-pem-key");

    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockCookieStore.get.mockReturnValue({ value: "stale-session-cookie" });

    expect(getAdminAuth()).toBeNull();
    await expect(getAuthenticatedUser()).resolves.toBeNull();

    consoleSpy.mockRestore();
  });

  it("handles landing, protected, and auth routes safely in proxy()", async () => {
    const landingReq = new NextRequest("https://nyxie-rho.vercel.app/");
    const landingRes = await proxy(landingReq);
    expect(landingRes.status).toBe(200);
    expect(landingRes.headers.get("x-middleware-next")).toBe("1");

    const protectedReq = new NextRequest(
      "https://nyxie-rho.vercel.app/dashboard"
    );
    const protectedRes = await proxy(protectedReq);
    expect(protectedRes.status).toBe(307);
    expect(protectedRes.headers.get("location")).toBe(
      "https://nyxie-rho.vercel.app/login"
    );
  });

  it("loads firebase-admin subpaths via CommonJS require without ERR_REQUIRE_ESM", () => {
    expect(() => require("firebase-admin/app")).not.toThrow();
    expect(() => require("firebase-admin/auth")).not.toThrow();
    expect(() => require("firebase-admin/firestore")).not.toThrow();
    expect(() => require("firebase-admin/storage")).not.toThrow();
  });
});
