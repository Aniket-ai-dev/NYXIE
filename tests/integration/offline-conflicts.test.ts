// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PATCH as patchTaskRoute } from "@/app/api/tasks/[id]/route";
import { PATCH as patchTxRoute } from "@/app/api/finance/transactions/[id]/route";
import { PATCH as patchReviewRoute } from "@/app/api/life/reviews/[id]/route";
import type { SyncQueueItem } from "@/lib/offline/db";
import {
  OFFLINE_MAX_RETRIES,
  mutateWithOfflineFallback,
  replayOfflineQueue,
  resolveConflictKeepServer,
  resolveConflictOverwriteMine,
  type SyncStoreAdapter,
} from "@/lib/offline/sync-engine";
import { createTransaction, createWallet, getWalletById } from "@/modules/finance/service";
import { createTask } from "@/modules/routine/service";
import {
  loadHarnessState,
  resetHarnessState,
  saveHarnessState,
} from "@/services/database/harness";

const mockGetAuth = vi.fn();
vi.mock("@/services/auth/session", () => ({
  getAuthenticatedUser: () => mockGetAuth(),
  LOCAL_SESSION_COOKIE: "lifeos_local_session",
}));

function makeMemoryStore(seed: SyncQueueItem[] = []): SyncStoreAdapter & { items: SyncQueueItem[] } {
  let seq = seed.length + 1;
  const items = seed.map((s) => ({ ...s }));
  return {
    items,
    async listAll() {
      return items.map((i) => ({ ...i }));
    },
    async add(item) {
      const id = seq++;
      items.push({ ...item, id });
      return id;
    },
    async update(id, patch) {
      const idx = items.findIndex((i) => i.id === id);
      if (idx >= 0) items[idx] = { ...items[idx]!, ...patch };
    },
    async remove(id) {
      const idx = items.findIndex((i) => i.id === id);
      if (idx >= 0) items.splice(idx, 1);
    },
  };
}

describe("Phase 1C offline sync reliability, conflicts, financial integrity & weekly reviews", () => {
  const userA = {
    id: "11111111-1111-4111-8111-111111111111",
    email: "a@nyxie.app",
    emailVerified: true,
  };

  beforeEach(() => {
    resetHarnessState();
    const state = loadHarnessState();
    state.users.push({
      id: userA.id,
      email: userA.email,
      passwordHash: "synthetic",
      passwordSalt: "synthetic",
      emailVerified: true,
      createdAt: new Date().toISOString(),
    });
    saveHarnessState(state);
    mockGetAuth.mockResolvedValue(userA);
  });

  it("reclaims expired syncing leases reusing the original idempotencyKey and skips active leases", async () => {
    const now = 1_000_000;
    const store = makeMemoryStore([
      {
        id: 1,
        idempotencyKey: "orig-idem-key-1",
        endpoint: "/api/tasks",
        method: "POST",
        payload: { title: "Recovered" },
        entityType: "task",
        title: "Recovered",
        ownerUserId: userA.id,
        status: "syncing",
        syncLeaseUntilMs: now - 1000, // expired
        attemptId: "stale-attempt",
        retryCount: 0,
        lastError: null,
        createdAt: new Date().toISOString(),
      },
      {
        id: 2,
        idempotencyKey: "active-tab-key",
        endpoint: "/api/tasks",
        method: "POST",
        payload: { title: "Locked by tab B" },
        entityType: "task",
        title: "Locked by tab B",
        ownerUserId: userA.id,
        status: "syncing",
        syncLeaseUntilMs: now + 20_000, // still active
        attemptId: "other-tab",
        retryCount: 0,
        lastError: null,
        createdAt: new Date().toISOString(),
      },
    ]);

    const seenKeys: string[] = [];
    const res = await replayOfflineQueue({
      store,
      activeUserId: userA.id,
      nowMs: now,
      fetchImpl: async (_url, init) => {
        const hdr = new Headers(init?.headers);
        seenKeys.push(hdr.get("Idempotency-Key") ?? "");
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      },
    });
    expect(res.synced).toBe(1);
    expect(seenKeys).toEqual(["orig-idem-key-1"]);
    expect(store.items.some((i) => i.id === 2)).toBe(true);
  });

  it("applies 2/4/8/16/32s backoff capped at 5 attempts, pauses on 401, fails immediately on 422, and refuses offline savings transfers", async () => {
    const blockedSavings = await mutateWithOfflineFallback(
      {
        endpoint: "/api/savings/goal-1/contribute",
        method: "POST",
        payload: { amount_minor: 5000 },
        entityType: "transaction",
        title: "Savings Transfer",
      },
      { isOnline: false, store: makeMemoryStore() }
    );
    expect(blockedSavings.queuedOffline).toBe(false);
    expect(blockedSavings.error).toMatch(/internet connection/i);

    const store = makeMemoryStore([
      {
        id: 1,
        idempotencyKey: "k-500",
        endpoint: "/api/tasks",
        method: "POST",
        payload: { title: "Transient" },
        entityType: "task",
        title: "Transient",
        ownerUserId: userA.id,
        status: "pending",
        retryCount: 0,
        lastError: null,
        createdAt: new Date().toISOString(),
      },
    ]);

    const delays: number[] = [];
    let t = 10_000;
    for (let attempt = 1; attempt <= OFFLINE_MAX_RETRIES; attempt++) {
      await replayOfflineQueue({
        store,
        activeUserId: userA.id,
        nowMs: t,
        fetchImpl: async () => new Response("{}", { status: 503 }),
      });
      const item = store.items[0]!;
      if (attempt < OFFLINE_MAX_RETRIES) {
        delays.push((item.nextRetryAtMs ?? 0) - t);
        t = item.nextRetryAtMs!;
      } else {
        expect(item.status).toBe("failed");
      }
    }
    expect(delays).toEqual([2000, 4000, 8000, 16000]);

    // 401 pauses immediately & 422 fails immediately
    const authStore = makeMemoryStore([
      {
        id: 10,
        idempotencyKey: "k-401",
        endpoint: "/api/tasks",
        method: "POST",
        payload: {},
        entityType: "task",
        title: "Needs Auth",
        ownerUserId: userA.id,
        status: "pending",
        retryCount: 0,
        lastError: null,
        createdAt: new Date().toISOString(),
      },
    ]);
    await replayOfflineQueue({
      store: authStore,
      activeUserId: userA.id,
      fetchImpl: async () => new Response("{}", { status: 401 }),
    });
    expect(authStore.items[0]?.status).toBe("auth_required");

    const valStore = makeMemoryStore([
      {
        id: 11,
        idempotencyKey: "k-422",
        endpoint: "/api/tasks",
        method: "POST",
        payload: {},
        entityType: "task",
        title: "Bad Payload",
        ownerUserId: userA.id,
        status: "pending",
        retryCount: 0,
        lastError: null,
        createdAt: new Date().toISOString(),
      },
    ]);
    await replayOfflineQueue({
      store: valStore,
      activeUserId: userA.id,
      fetchImpl: async () => new Response("{}", { status: 422 }),
    });
    expect(valStore.items[0]?.status).toBe("failed");
  });

  it("returns 409 EDIT_CONFLICT with serverVersion/changedFields without modifying wallet balances, and resolves cleanly", async () => {
    const task = await createTask(userA.id, {
      title: "Original Task",
      notes: "",
      category: "Work",
      priority: "medium",
      status: "todo",
      timezone: "Asia/Kolkata",
    });

    const staleTaskRes = await patchTaskRoute(
      new NextRequest(`http://localhost:3000/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: "Stale Client Title",
          expected_updated_at: "2020-01-01T00:00:00.000Z",
        }),
      }),
      { params: Promise.resolve({ id: task.id }) }
    );
    expect(staleTaskRes.status).toBe(409);
    const conflictJson = (await staleTaskRes.json()) as {
      code: string;
      serverVersion: { title: string; updated_at: string };
      changedFields: string[];
    };
    expect(conflictJson.code).toBe("EDIT_CONFLICT");
    expect(conflictJson.serverVersion.title).toBe("Original Task");
    expect(conflictJson.changedFields).toContain("title");

    // Capture into offline store & test Overwrite with Mine + Keep Server
    const conflictStore = makeMemoryStore([
      {
        id: 1,
        idempotencyKey: "k-conflict-1",
        endpoint: `/api/tasks/${task.id}`,
        method: "PATCH",
        payload: { title: "Local Title" },
        expectedUpdatedAt: "2020-01-01T00:00:00.000Z",
        entityType: "task",
        title: "Original Task",
        ownerUserId: userA.id,
        status: "pending",
        retryCount: 0,
        lastError: null,
        createdAt: new Date().toISOString(),
      },
    ]);
    await replayOfflineQueue({
      store: conflictStore,
      activeUserId: userA.id,
      fetchImpl: async () =>
        new Response(JSON.stringify(conflictJson), { status: 409 }),
    });
    expect(conflictStore.items[0]?.status).toBe("conflict");
    await resolveConflictOverwriteMine(
      conflictStore.items[0]!,
      conflictJson.serverVersion.updated_at,
      conflictStore
    );
    expect(conflictStore.items[0]?.status).toBe("pending");
    expect(conflictStore.items[0]?.expectedUpdatedAt).toBe(
      conflictJson.serverVersion.updated_at
    );
    expect(conflictStore.items[0]?.idempotencyKey).not.toBe("k-conflict-1");
    await resolveConflictKeepServer(1, conflictStore);
    expect(conflictStore.items).toHaveLength(0);

    // Financial integrity: conflicting tx edit MUST NOT alter wallet balance!
    const w = await createWallet(userA.id, {
      name: "Checking",
      type: "bank",
      currency: "INR",
      opening_balance_minor: 50000,
    });
    const { transaction: tx } = await createTransaction(userA.id, {
      wallet_id: w.id,
      type: "expense",
      status: "actual",
      amount_minor: 10000,
      currency: "INR",
      category_name: "Food",
      payment_method: "upi",
      merchant_or_title: "Lunch",
      notes: "",
      source_module: "manual",
    });
    const beforeWallet = await getWalletById(userA.id, w.id);
    expect(beforeWallet?.current_balance_minor).toBe(40000);

    const txConflict = await patchTxRoute(
      new NextRequest(`http://localhost:3000/api/finance/transactions/${tx.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          amount_minor: 25000,
          expected_updated_at: "2020-01-01T00:00:00.000Z",
        }),
      }),
      { params: Promise.resolve({ id: tx.id }) }
    );
    expect(txConflict.status).toBe(409);
    const afterWallet = await getWalletById(userA.id, w.id);
    expect(afterWallet?.current_balance_minor).toBe(40000);
  });

  it("persists weekly reviews with immutable ISO period bounds", async () => {
    const res1 = await patchReviewRoute(
      new NextRequest("http://localhost:3000/api/life/reviews/weekly_2026-W53", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "weekly",
          reflection_q1: "Shipped Phase 1",
          next_priorities: ["Focus on Phase 2"],
          mark_completed: true,
        }),
      }),
      { params: Promise.resolve({ id: "weekly_2026-W53" }) }
    );
    expect(res1.status).toBe(200);
    const j1 = (await res1.json()) as {
      review: { id: string; period_start_local: string; period_end_local: string };
    };
    expect(j1.review.id).toBe("weekly_2026-W53");
    expect(j1.review.period_start_local).toBe("2026-12-28");
    expect(j1.review.period_end_local).toBe("2027-01-03");
  });
});
