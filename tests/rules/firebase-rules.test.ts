import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Firebase Emulator Suite Rules Tests (FIX-003, FIX-025).
 *
 * NOTE: Runtime execution requires an active Firebase Emulator Suite:
 *   firebase emulators:start --only firestore,storage
 * When FIRESTORE_EMULATOR_HOST / FIREBASE_STORAGE_EMULATOR_HOST are unset,
 * these tests are skipped honestly so local runs never falsely claim pass.
 *
 * Run with:
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 \
 *   FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199 \
 *   npx vitest run tests/rules/firebase-rules.test.ts
 */

const hasFirestoreEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const hasStorageEmulator = Boolean(process.env.FIREBASE_STORAGE_EMULATOR_HOST);

describe.skipIf(!hasFirestoreEmulator)(
  "Cloud Firestore security rules (Emulator runtime)",
  () => {
    it("enforces default-deny, owner read isolation, and blocks client writes to server-only collections", async () => {
      const {
        initializeTestEnvironment,
        assertFails,
        assertSucceeds,
      } = await import("@firebase/rules-unit-testing");

      const rules = fs.readFileSync(
        path.resolve(process.cwd(), "firestore.rules"),
        "utf8"
      );

      const testEnv = await initializeTestEnvironment({
        projectId: "nyxie-rules-test",
        firestore: { rules },
      });

      try {
        // Seed fixtures with rules disabled (simulating Firebase Admin SDK writes)
        await testEnv.withSecurityRulesDisabled(async (ctx) => {
          const db = ctx.firestore();
          await db.doc("users/alice/tasks/t1").set({ title: "Alice Task" });
          await db.doc("users/alice/audit_logs/a1").set({ action: "auth.login" });
          await db.doc("users/alice/ai_usage_logs/u1").set({ tokens: 10 });
          await db.doc("users/alice/meta/profile").set({ display_name: "Alice" });
          await db.doc("users/alice/meta/unknown_secret").set({ flag: true });
          await db.doc("users/alice/_idempotency/k1").set({ entityId: "t1" });
          await db
            .doc("users/alice/ai_connections/google")
            .set({ encrypted_key: "cipher" });
          await db
            .doc("users/alice/push_subscriptions/p1")
            .set({ endpoint: "https://fcm.googleapis.com/fcm/send/abc" });
          await db.doc("users/alice/wallets/w1").set({ current_balance_minor: 1000 });
          await db.doc("users/alice/daily_logs/2027-01-02").set({ log_date_local: "2027-01-02" });
          await db.doc("users/alice/reviews/weekly_2026-W53").set({ kind: "weekly" });
          await db.doc("users/alice/joy_items/j1").set({ title: "Learn baking" });
          await db.doc("users/alice/travel_items/tr1").set({ destination: "Kyoto" });
          await db.doc("users/alice/future_letters/fl1").set({ ciphertext: "secret" });
          await db.doc("users/alice/savings_goals/sg1").set({ title: "Emergency" });
          await db.doc("users/alice/savings_contributions/sc1").set({ kind: "earmark" });
          await db.doc("notification_jobs/j1").set({ user_id: "alice", status: "pending" });
          await db.doc("_rate_limits/abc").set({ count: 1 });
        });

        const aliceDb = testEnv.authenticatedContext("alice").firestore();
        const bobDb = testEnv.authenticatedContext("bob").firestore();
        const anonDb = testEnv.unauthenticatedContext().firestore();

        // Owner can read allowed collections & allowlisted meta docs
        await assertSucceeds(aliceDb.doc("users/alice/tasks/t1").get());
        await assertSucceeds(aliceDb.doc("users/alice/audit_logs/a1").get());
        await assertSucceeds(aliceDb.doc("users/alice/ai_usage_logs/u1").get());
        await assertSucceeds(aliceDb.doc("users/alice/meta/profile").get());
        await assertSucceeds(aliceDb.doc("users/alice/wallets/w1").get());
        await assertSucceeds(aliceDb.doc("users/alice/daily_logs/2027-01-02").get());
        await assertSucceeds(aliceDb.doc("users/alice/reviews/weekly_2026-W53").get());
        await assertSucceeds(aliceDb.doc("users/alice/joy_items/j1").get());
        await assertSucceeds(aliceDb.doc("users/alice/travel_items/tr1").get());
        await assertSucceeds(aliceDb.doc("users/alice/savings_goals/sg1").get());
        await assertSucceeds(aliceDb.doc("users/alice/savings_contributions/sc1").get());
        await assertSucceeds(aliceDb.doc("notification_jobs/j1").get());

        // Owner cannot read unknown meta keys or server-only secret/infra collections (incl. Q2 future_letters)
        await assertFails(aliceDb.doc("users/alice/meta/unknown_secret").get());
        await assertFails(aliceDb.doc("users/alice/_idempotency/k1").get());
        await assertFails(aliceDb.doc("users/alice/ai_connections/google").get());
        await assertFails(aliceDb.doc("users/alice/push_subscriptions/p1").get());
        await assertFails(aliceDb.doc("users/alice/future_letters/fl1").get());
        await assertFails(aliceDb.doc("_rate_limits/abc").get());

        // Owner cannot write/update/delete ANY collection directly from client
        await assertFails(aliceDb.doc("users/alice/audit_logs/a1").delete());
        await assertFails(
          aliceDb.doc("users/alice/audit_logs/a1").set({ action: "forged" })
        );
        await assertFails(
          aliceDb.doc("users/alice/ai_usage_logs/u2").set({ tokens: 99 })
        );
        await assertFails(
          aliceDb.doc("users/alice/meta/profile").update({ display_name: "Evil" })
        );
        await assertFails(
          aliceDb.doc("users/alice/_idempotency/k2").set({ entityId: "fake" })
        );
        await assertFails(
          aliceDb
            .doc("users/alice/ai_connections/openai")
            .set({ encrypted_key: "x" })
        );
        await assertFails(
          aliceDb
            .doc("users/alice/wallets/w1")
            .update({ current_balance_minor: 9999999 })
        );
        await assertFails(
          aliceDb.doc("users/alice/tasks/t2").set({ title: "Bypass" })
        );
        await assertFails(
          aliceDb.doc("users/alice/daily_logs/2027-01-03").set({ log_date_local: "2027-01-03" })
        );
        await assertFails(
          aliceDb.doc("users/alice/reviews/weekly_2027-W01").set({ kind: "weekly" })
        );
        await assertFails(
          aliceDb.doc("users/alice/future_letters/fl2").set({ ciphertext: "forged" })
        );
        await assertFails(
          aliceDb.doc("users/alice/savings_goals/sg2").set({ title: "Forged" })
        );
        await assertFails(
          aliceDb.doc("users/alice/savings_contributions/sc2").set({ kind: "transfer" })
        );
        await assertFails(
          aliceDb.doc("users/alice/unknown_col/x1").set({ bad: true })
        );
        await assertFails(
          aliceDb.doc("notification_jobs/j1").update({ user_id: "bob" })
        );
        await assertFails(
          aliceDb.doc("notification_jobs/j2").set({ user_id: "alice" })
        );

        // Cross-user isolation
        await assertFails(bobDb.doc("users/alice/tasks/t1").get());
        await assertFails(bobDb.doc("users/alice/wallets/w1").get());
        await assertFails(bobDb.doc("users/alice/daily_logs/2027-01-02").get());
        await assertFails(bobDb.doc("users/alice/reviews/weekly_2026-W53").get());
        await assertFails(bobDb.doc("users/alice/future_letters/fl1").get());
        await assertFails(bobDb.doc("users/alice/savings_goals/sg1").get());
        await assertFails(bobDb.doc("users/alice/savings_contributions/sc1").get());
        await assertFails(bobDb.doc("users/alice/audit_logs/a1").get());
        await assertFails(bobDb.doc("users/alice/meta/profile").get());
        await assertFails(bobDb.doc("notification_jobs/j1").get());

        // Unauthenticated denial
        await assertFails(anonDb.doc("users/alice/tasks/t1").get());
        await assertFails(anonDb.doc("users/alice/wallets/w1").get());
        await assertFails(anonDb.doc("notification_jobs/j1").get());
      } finally {
        await testEnv.cleanup();
      }
    });
  }
);

describe.skipIf(!hasStorageEmulator)(
  "Firebase Storage security rules (Emulator runtime)",
  () => {
    it("allows owner reads for valid receipt extensions and denies direct client writes", async () => {
      const {
        initializeTestEnvironment,
        assertFails,
        assertSucceeds,
      } = await import("@firebase/rules-unit-testing");

      const rules = fs.readFileSync(
        path.resolve(process.cwd(), "storage.rules"),
        "utf8"
      );

      const testEnv = await initializeTestEnvironment({
        projectId: "nyxie-rules-test",
        storage: { rules },
      });

      try {
        await testEnv.withSecurityRulesDisabled(async (ctx) => {
          const storage = ctx.storage();
          await storage
            .ref("receipts/alice/sample-receipt.png")
            .putString("fake-png-bytes", "raw", { contentType: "image/png" });
          await storage
            .ref("receipts/alice/invoice.pdf")
            .putString("%PDF-1.4", "raw", { contentType: "application/pdf" });
          await storage
            .ref("receipts/alice/evil.html")
            .putString("<script>alert(1)</script>", "raw", {
              contentType: "text/html",
            });
        });

        const aliceStorage = testEnv.authenticatedContext("alice").storage();
        const bobStorage = testEnv.authenticatedContext("bob").storage();
        const anonStorage = testEnv.unauthenticatedContext().storage();

        // Owner read succeeds for valid extensions
        await assertSucceeds(
          aliceStorage.ref("receipts/alice/sample-receipt.png").getMetadata()
        );
        await assertSucceeds(
          aliceStorage.ref("receipts/alice/invoice.pdf").getMetadata()
        );

        // Owner read denied for disallowed extension
        await assertFails(
          aliceStorage.ref("receipts/alice/evil.html").getMetadata()
        );

        // Direct client uploads & deletes are denied (server-only via Admin SDK)
        await assertFails(
          aliceStorage
            .ref("receipts/alice/evil.svg")
            .putString("<svg/>", "raw", { contentType: "image/svg+xml" })
            .then(() => undefined)
        );
        await assertFails(
          aliceStorage
            .ref("receipts/alice/direct.png")
            .putString("png", "raw", { contentType: "image/png" })
            .then(() => undefined)
        );
        await assertFails(
          aliceStorage.ref("receipts/alice/sample-receipt.png").delete()
        );

        // Cross-user and anonymous reads & deletes denied
        await assertFails(
          bobStorage.ref("receipts/alice/sample-receipt.png").getMetadata()
        );
        await assertFails(
          bobStorage.ref("receipts/alice/sample-receipt.png").delete()
        );
        await assertFails(
          anonStorage.ref("receipts/alice/sample-receipt.png").getMetadata()
        );
      } finally {
        await testEnv.cleanup();
      }
    });
  }
);

describe("Rules test suite metadata check", () => {
  it("reports static rules files exist for Emulator suite execution", () => {
    expect(fs.existsSync(path.resolve(process.cwd(), "firestore.rules"))).toBe(
      true
    );
    expect(fs.existsSync(path.resolve(process.cwd(), "storage.rules"))).toBe(
      true
    );
  });
});
