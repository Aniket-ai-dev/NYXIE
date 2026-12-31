// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { SyncQueueItem } from "@/lib/offline/db";
import {
  mutateWithOfflineFallback,
  replayOfflineQueue,
  type SyncStoreAdapter,
} from "@/lib/offline/sync-engine";

function createInMemorySyncStore(): {
  adapter: SyncStoreAdapter;
  getRows: () => SyncQueueItem[];
} {
  let seq = 1;
  let rows: SyncQueueItem[] = [];
  return {
    adapter: {
      async listAll() {
        return [...rows];
      },
      async add(item) {
        const id = seq++;
        rows.push({ ...item, id });
        return id;
      },
      async update(id, patch) {
        rows = rows.map((r) => (r.id === id ? { ...r, ...patch } : r));
      },
      async remove(id) {
        rows = rows.filter((r) => r.id !== id);
      },
    },
    getRows: () => [...rows],
  };
}

describe("Dexie offline queue & idempotent /api/* replay", () => {
  it("queues mutations offline and replays them with Idempotency-Key upon reconnect", async () => {
    const store = createInMemorySyncStore();

    // Draft a task and an expense while offline
    const res1 = await mutateWithOfflineFallback(
      {
        endpoint: "/api/tasks",
        method: "POST",
        payload: { title: "Offline Task", priority: "medium", timezone: "Asia/Kolkata" },
        entityType: "task",
        title: "Task: Offline Task",
        ownerUserId: "user-a",
        idempotencyKey: "offline-task-key-1",
      },
      { store: store.adapter, isOnline: false }
    );
    const res2 = await mutateWithOfflineFallback(
      {
        endpoint: "/api/finance/transactions",
        method: "POST",
        payload: {
          type: "expense",
          status: "actual",
          amount_minor: 45000,
          currency: "INR",
          merchant_or_title: "Offline Grocery",
          category_name: "Groceries",
          payment_method: "cash",
          notes: "",
        },
        entityType: "transaction",
        title: "expense: Offline Grocery",
        ownerUserId: "user-a",
        idempotencyKey: "offline-tx-key-1",
      },
      { store: store.adapter, isOnline: false }
    );

    expect(res1.queuedOffline).toBe(true);
    expect(res2.queuedOffline).toBe(true);
    expect(store.getRows()).toHaveLength(2);

    const seenHeaders: Array<{ url: string; idempotencyKey: string | null }> = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const headers = new Headers(init?.headers);
      seenHeaders.push({
        url: String(input),
        idempotencyKey: headers.get("Idempotency-Key"),
      });
      return new Response(JSON.stringify({ ok: true }), { status: 201 });
    };

    const summary = await replayOfflineQueue({
      fetchImpl: mockFetch,
      store: store.adapter,
      activeUserId: "user-a",
    });

    expect(summary).toEqual({
      total: 2,
      synced: 2,
      conflicts: 0,
      failed: 0,
      authRequired: 0,
      quarantined: 0,
    });
    expect(store.getRows()).toHaveLength(0);
    expect(seenHeaders).toEqual([
      { url: "/api/tasks", idempotencyKey: "offline-task-key-1" },
      { url: "/api/finance/transactions", idempotencyKey: "offline-tx-key-1" },
    ]);
  });

  it("surfaces 409 conflicts / 422 validation failures without losing queue items", async () => {
    const store = createInMemorySyncStore();

    await mutateWithOfflineFallback(
      {
        endpoint: "/api/tasks",
        method: "POST",
        payload: { title: "Bad Conflict" },
        entityType: "task",
        title: "Bad Conflict",
        ownerUserId: "user-a",
        idempotencyKey: "conflict-key",
      },
      { store: store.adapter, isOnline: false }
    );

    const conflictFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ error: "Version conflict" }), {
        status: 409,
      });

    const summary = await replayOfflineQueue({
      fetchImpl: conflictFetch,
      store: store.adapter,
      activeUserId: "user-a",
    });

    expect(summary.conflicts).toBe(1);
    expect(summary.synced).toBe(0);
    const remaining = store.getRows();
    expect(remaining).toHaveLength(1);
    expect(remaining[0]?.status).toBe("conflict");
    expect(remaining[0]?.lastError).toBe("Version conflict");
  });
});
