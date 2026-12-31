import crypto from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";

const hasFirestoreEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);

let activeDb: FirebaseFirestore.Firestore | null = null;
vi.mock("@/lib/firebase/admin", () => ({
  getAdminDb: () => activeDb,
}));

import { createFirestoreRateLimitStore } from "@/lib/security/rate-limit";

/**
 * Real multi-instance atomic Firestore rate-limiting & TTL expired-document
 * verification running NYXIE's actual `createFirestoreRateLimitStore()` directly
 * against two independent Firebase Admin SDK clients connected to the local
 * Cloud Firestore Emulator.
 */
describe.skipIf(!hasFirestoreEmulator)(
  "Distributed Firestore rate limiter & TTL semantics (Emulator runtime)",
  () => {
    const projectId = "nyxie-rules-test";
    const apps: Array<import("firebase-admin/app").App> = [];

    afterAll(async () => {
      activeDb = null;
      const { deleteApp } = await import("firebase-admin/app");
      await Promise.all(apps.map((a) => deleteApp(a).catch(() => {})));
    });

    it("enforces atomic counter updates across two independent instances and resets expired TTL docs before sweep", async () => {
      const { initializeApp } = await import("firebase-admin/app");
      const { getFirestore, Timestamp } = await import("firebase-admin/firestore");

      const appA = initializeApp({ projectId }, "rl-prod-instance-a");
      const appB = initializeApp({ projectId }, "rl-prod-instance-b");
      apps.push(appA, appB);

      const dbA = getFirestore(appA);
      const dbB = getFirestore(appB);

      // Two independent store instances backed by separate Firebase App connections
      const store = createFirestoreRateLimitStore();
      const hitVia = (db: FirebaseFirestore.Firestore, key: string) => {
        activeDb = db;
        return store.hit(key, 4, 30_000);
      };

      const key = `dist-rl:${crypto.randomUUID()}`;
      const results = await Promise.all(
        Array.from({ length: 10 }, (_, idx) =>
          hitVia(idx % 2 === 0 ? dbA : dbB, key)
        )
      );

      expect(results.filter((r) => r.allowed)).toHaveLength(4);
      expect(results.filter((r) => !r.allowed)).toHaveLength(6);

      // Verify `expiresAt` is stored as a Firestore Timestamp (required for GCP TTL policy)
      const docId = crypto.createHash("sha256").update(key).digest("hex");
      const docSnap = await dbA.collection("_rate_limits").doc(docId).get();
      expect(docSnap.exists).toBe(true);
      expect(docSnap.data()?.expiresAt).toBeInstanceOf(Timestamp);

      // Simulate expired document still present before GCP TTL sweep runs
      await dbA.collection("_rate_limits").doc(docId).set({
        count: 999,
        resetAtMs: Date.now() - 5_000,
        expiresAt: new Date(Date.now() - 1_000),
        updated_at: new Date().toISOString(),
      });

      const afterExpiry = await hitVia(dbB, key);
      expect(afterExpiry.allowed).toBe(true);
      expect(afterExpiry.remaining).toBe(3);

      // Verify backend outage fails closed cleanly via checkRateLimitAsync
      const { checkRateLimitAsync } = await import("@/lib/security/rate-limit");
      activeDb = null;
      vi.stubEnv("VITEST", "false");
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("E2E_LOCAL_HARNESS", "0");
      vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
      vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const failClosed = await checkRateLimitAsync("api:test:uid", 10, 60_000);
      expect(failClosed.unavailable).toBe(true);
      expect(failClosed.allowed).toBe(false);
      expect(warnSpy.mock.calls.flat().join(" ")).toContain("rate_limit.unavailable");
      warnSpy.mockRestore();
      vi.unstubAllEnvs();
    });
  }
);
