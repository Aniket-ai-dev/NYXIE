import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isFirebaseConfigured, isLocalHarnessAllowed } from "@/lib/env";
import { resetHarnessState } from "@/services/database/harness";
import {
  computeBudgetSnapshot,
  createBudget,
  createTransaction,
  createWallet,
  deleteBudget,
  deleteWallet,
  listTransactions,
} from "@/modules/finance/service";
import {
  createTask,
  createReminder,
  updateTask,
  updateReminder,
} from "@/modules/routine/service";
import {
  dispatchDueNotificationJobs,
  updateClaimedJobIfOwned,
} from "@/modules/notifications/scheduler";
import { loadHarnessState, mutateHarnessState } from "@/services/database/harness";

describe("Phase 0 Track M regression invariants", () => {
  const userId = "11111111-1111-4111-8111-111111111111";

  beforeEach(() => {
    resetHarnessState();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("appends quick completion notes instead of overwriting existing task notes", async () => {
    const task = await createTask(userId, {
      title: "Pay broadband bill",
      notes: "Account #4201 due on 5th",
      category: "Bills",
      priority: "high",
      status: "todo",
      timezone: "Asia/Kolkata",
    });

    const updated = await updateTask(userId, task.id, {
      status: "completed",
      append_note: "Paid via UPI ref 9912",
    });

    expect(updated.notes).toBe("Account #4201 due on 5th\n\nPaid via UPI ref 9912");
    expect(updated.status).toBe("completed");
  });

  it("scopes budget snapshots strictly to matching currency and period bounds", async () => {
    const wallet = await createWallet(userId, {
      name: "Primary",
      type: "bank",
      currency: "INR",
      opening_balance_minor: 500000,
    });
    const decBudget = await createBudget(userId, {
      name: "Dec Budget",
      period_type: "monthly",
      period_start: "2026-12-01",
      period_end: "2026-12-31",
      total_limit_minor: 200000,
      currency: "INR",
      alert_threshold_pct: 80,
    });

    await createTransaction(userId, {
      wallet_id: wallet.id,
      budget_id: decBudget.id,
      type: "expense",
      status: "actual",
      amount_minor: 50000,
      currency: "INR",
      category_name: "Food",
      payment_method: "upi",
      merchant_or_title: "Dec Lunch",
      notes: "",
      source_module: "manual",
      occurred_at: "2026-12-10T10:00:00.000Z",
    });
    // Out-of-period Jan transaction linked to Dec budget MUST NOT distort Dec snapshot
    await createTransaction(userId, {
      wallet_id: wallet.id,
      budget_id: decBudget.id,
      type: "expense",
      status: "actual",
      amount_minor: 90000,
      currency: "INR",
      category_name: "Food",
      payment_method: "upi",
      merchant_or_title: "Jan Lunch",
      notes: "",
      source_module: "manual",
      occurred_at: "2027-01-02T10:00:00.000Z",
    });

    const txs = await listTransactions(userId);
    const snap = computeBudgetSnapshot(decBudget, txs);
    expect(snap.actualSpendMinor).toBe(50000);
    expect(snap.remainingMinor).toBe(150000);

    // Deleting the budget nulls out budget_id on linked transactions cleanly
    await deleteBudget(userId, decBudget.id);
    const afterDelete = await listTransactions(userId);
    expect(afterDelete.every((t) => t.budget_id === null)).toBe(true);
  });

  it("blocks deleting a wallet referenced by a shopping list", async () => {
    const wallet = await createWallet(userId, {
      name: "Grocery Wallet",
      type: "upi",
      currency: "INR",
      opening_balance_minor: 100000,
    });
    mutateHarnessState((state) => {
      state.collections.shopping_lists = [
        {
          id: "list-1",
          user_id: userId,
          target_wallet_id: wallet.id,
          title: "Monthly Ration",
        },
      ];
    });
    await expect(deleteWallet(userId, wallet.id)).rejects.toThrow(/shopping lists/i);
  });

  it("updates pending notification_job payload when reminder title changes without changing remind_at", async () => {
    const remindAt = "2027-02-10T10:00:00.000Z";
    const reminder = await createReminder(userId, {
      title: "Old title",
      notes: "Old note",
      category: "bill",
      remind_at: remindAt,
      timezone: "Asia/Kolkata",
    });

    await updateReminder(userId, reminder.id, {
      title: "New title",
      notes: "Updated note",
    });

    const state = loadHarnessState();
    const jobs = (state.collections.notification_jobs ?? []) as Array<{
      reminder_id?: string;
      title?: string;
      body?: string;
      status?: string;
    }>;
    const job = jobs.find((j) => j.reminder_id === reminder.id);
    expect(job?.title).toBe("New title");
    expect(job?.body).toBe("Updated note");
    expect(job?.status).toBe("pending");
  });

  it("recovers stale processing notification_jobs older than 5 minutes", async () => {
    const staleAt = "2027-01-01T10:00:00.000Z";
    const now = new Date("2027-01-01T10:10:00.000Z");
    mutateHarnessState((state) => {
      state.collections.notification_jobs = [
        {
          id: "stale-job-1",
          user_id: userId,
          category: "task",
          title: "Recovered alert",
          body: "Should retry",
          scheduled_for: staleAt,
          status: "processing",
          dedupe_key: "stale:1",
          attempts: 1,
          last_error: null,
          created_at: staleAt,
          updated_at: staleAt,
        },
      ];
    });

    const summary = await dispatchDueNotificationJobs(now);
    expect(summary.processed).toBe(1);
    expect(summary.sentCount).toBe(1);
  });

  it("prevents a slow worker with a stale claim_token from overwriting a reclaimed job", async () => {
    const staleAt = "2027-01-01T10:00:00.000Z";
    const now = new Date("2027-01-01T10:10:00.000Z");
    mutateHarnessState((state) => {
      state.collections.notification_jobs = [
        {
          id: "fenced-job-1",
          user_id: userId,
          category: "task",
          title: "Fenced alert",
          body: "Only current claim owner may finalize",
          scheduled_for: staleAt,
          status: "processing",
          claim_token: "worker-a-stale-token",
          dedupe_key: "fenced:1",
          attempts: 1,
          last_error: null,
          created_at: staleAt,
          updated_at: staleAt,
        },
      ];
    });

    // Worker B reclaims the stale job with a new token and marks it sent
    mutateHarnessState((state) => {
      const jobs = state.collections.notification_jobs as Array<Record<string, unknown>>;
      jobs[0] = {
        ...jobs[0],
        claim_token: "worker-b-new-token",
        attempts: 2,
        updated_at: now.toISOString(),
      };
    });

    // Slow Worker A wakes up and attempts to finalize with its old token -> MUST be rejected!
    const workerAWrite = await updateClaimedJobIfOwned(
      userId,
      "fenced-job-1",
      "worker-a-stale-token",
      { status: "failed", claim_token: null, last_error: "slow worker overwrite" }
    );
    expect(workerAWrite).toBe(false);

    // Current owner Worker B succeeds
    const workerBWrite = await updateClaimedJobIfOwned(
      userId,
      "fenced-job-1",
      "worker-b-new-token",
      { status: "sent", claim_token: null, last_error: null }
    );
    expect(workerBWrite).toBe(true);

    const state = loadHarnessState();
    const job = (state.collections.notification_jobs as Array<{ status?: string; claim_token?: string | null; last_error?: string | null }>)[0];
    expect(job?.status).toBe("sent");
    expect(job?.claim_token).toBeNull();
    expect(job?.last_error).toBeNull();
  });

  it("fails stale processing job terminally after MAX_PUSH_ATTEMPTS without re-sending", async () => {
    const staleAt = "2027-01-01T10:00:00.000Z";
    const now = new Date("2027-01-01T10:10:00.000Z");
    mutateHarnessState((state) => {
      state.collections.notification_jobs = [
        {
          id: "exhausted-job-1",
          user_id: userId,
          category: "task",
          title: "Exhausted alert",
          body: "Should fail terminally",
          scheduled_for: staleAt,
          status: "processing",
          claim_token: "dead-token",
          dedupe_key: "exhausted:1",
          attempts: 3,
          last_error: null,
          created_at: staleAt,
          updated_at: staleAt,
        },
      ];
    });

    const summary = await dispatchDueNotificationJobs(now);
    expect(summary.processed).toBe(1);
    expect(summary.failedCount).toBe(1);
    expect(summary.sentCount).toBe(0);
    const job = (loadHarnessState().collections.notification_jobs as Array<{ status?: string; claim_token?: string | null }>)[0];
    expect(job?.status).toBe("failed");
    expect(job?.claim_token).toBeNull();
  });

  it("rejects updateClaimedJobIfOwned if status is no longer processing even with matching claim_token", async () => {
    const nowIso = "2027-01-01T10:10:00.000Z";
    mutateHarnessState((state) => {
      state.collections.notification_jobs = [
        {
          id: "status-changed-job",
          user_id: userId,
          category: "task",
          title: "Already sent",
          body: "Should reject overwrite",
          scheduled_for: nowIso,
          status: "sent",
          claim_token: "matching-token",
          dedupe_key: "status:1",
          attempts: 1,
          last_error: null,
          created_at: nowIso,
          updated_at: nowIso,
        },
      ];
    });
    const wrote = await updateClaimedJobIfOwned(
      userId,
      "status-changed-job",
      "matching-token",
      { status: "failed", claim_token: null, last_error: "late error" }
    );
    expect(wrote).toBe(false);
    const job = (loadHarnessState().collections.notification_jobs as Array<{ status?: string }>)[0];
    expect(job?.status).toBe("sent");
  });

  it("hardens isLocalHarnessAllowed and isFirebaseConfigured across deployment environments", () => {
    const setFirebaseCreds = () => {
      vi.stubEnv("NEXT_PUBLIC_FIREBASE_API_KEY", "AIzaTestKey1234567890");
      vi.stubEnv("NEXT_PUBLIC_FIREBASE_PROJECT_ID", "nyxie-prod");
      vi.stubEnv("FIREBASE_PROJECT_ID", "nyxie-prod");
      vi.stubEnv(
        "FIREBASE_CLIENT_EMAIL",
        "firebase-adminsdk@nyxie-prod.iam.gserviceaccount.com"
      );
      vi.stubEnv("FIREBASE_PRIVATE_KEY", "-----BEGIN PRIVATE KEY-----\\nX\\n-----END PRIVATE KEY-----");
    };

    // 1. Vercel production: ALWAYS disabled even with both harness flags
    vi.stubEnv("VITEST", "");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("E2E_LOCAL_HARNESS", "1");
    vi.stubEnv("ALLOW_NON_VERCEL_HARNESS", "1");
    setFirebaseCreds();
    expect(isFirebaseConfigured()).toBe(true);
    expect(isLocalHarnessAllowed()).toBe(false);

    // 2. Non-Vercel production host (Docker/Railway/Fly) with E2E_LOCAL_HARNESS=1 alone: MUST stay blocked!
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("E2E_LOCAL_HARNESS", "1");
    vi.stubEnv("ALLOW_NON_VERCEL_HARNESS", "");
    expect(isFirebaseConfigured()).toBe(true);
    expect(isLocalHarnessAllowed()).toBe(false);

    // 3. Non-Vercel production host with NO Firebase creds and NO opt-in: MUST stay blocked!
    vi.stubEnv("NEXT_PUBLIC_FIREBASE_API_KEY", "");
    vi.stubEnv("FIREBASE_PRIVATE_KEY", "");
    vi.stubEnv("E2E_LOCAL_HARNESS", "");
    expect(isLocalHarnessAllowed()).toBe(false);

    // 4. Local Playwright E2E `next start`: explicit dual opt-in works
    vi.stubEnv("E2E_LOCAL_HARNESS", "1");
    vi.stubEnv("ALLOW_NON_VERCEL_HARNESS", "1");
    expect(isFirebaseConfigured()).toBe(false);
    expect(isLocalHarnessAllowed()).toBe(true);

    // 5. Vercel preview with explicit E2E_LOCAL_HARNESS=1: allowed
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("ALLOW_NON_VERCEL_HARNESS", "");
    expect(isFirebaseConfigured()).toBe(false);
    expect(isLocalHarnessAllowed()).toBe(true);

    // 6. Standard development without Firebase creds: allowed
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("E2E_LOCAL_HARNESS", "");
    expect(isLocalHarnessAllowed()).toBe(true);

    // 7. Vitest mode: harness enabled
    vi.stubEnv("VITEST", "true");
    vi.stubEnv("NODE_ENV", "test");
    expect(isFirebaseConfigured()).toBe(false);
    expect(isLocalHarnessAllowed()).toBe(true);
  });
});
