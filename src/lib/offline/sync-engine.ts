import { getOfflineDb, type SyncQueueItem } from "./db";

export interface SyncStoreAdapter {
  listAll(): Promise<SyncQueueItem[]>;
  add(item: Omit<SyncQueueItem, "id">): Promise<number>;
  update(id: number, patch: Partial<SyncQueueItem>): Promise<void>;
  remove(id: number): Promise<void>;
}

const dexieAdapter: SyncStoreAdapter = {
  async listAll() {
    const db = getOfflineDb();
    if (!db) return [];
    return db.syncQueue.orderBy("id").toArray();
  },
  async add(item) {
    const db = getOfflineDb();
    if (!db) throw new Error("IndexedDB unavailable.");
    return db.syncQueue.add(item);
  },
  async update(id, patch) {
    const db = getOfflineDb();
    if (!db) return;
    await db.syncQueue.update(id, patch);
  },
  async remove(id) {
    const db = getOfflineDb();
    if (!db) return;
    await db.syncQueue.delete(id);
  },
};

export interface OfflineMutationRequest {
  endpoint: string;
  method: "POST" | "PATCH" | "DELETE";
  payload: Record<string, unknown>;
  entityType: SyncQueueItem["entityType"];
  title: string;
  idempotencyKey?: string;
}

export interface OfflineMutationResult {
  queuedOffline: boolean;
  responseOk: boolean;
  status: number;
  data?: unknown;
  error?: string;
}

export async function enqueueOfflineMutation(
  req: OfflineMutationRequest,
  store: SyncStoreAdapter = dexieAdapter
): Promise<SyncQueueItem> {
  const item: Omit<SyncQueueItem, "id"> = {
    idempotencyKey: req.idempotencyKey ?? crypto.randomUUID(),
    endpoint: req.endpoint,
    method: req.method,
    payload: req.payload,
    entityType: req.entityType,
    title: req.title,
    status: "pending",
    retryCount: 0,
    lastError: null,
    createdAt: new Date().toISOString(),
  };
  const id = await store.add(item);
  return { ...item, id };
}

/**
 * Attempts a live idempotent /api/* call when online; if offline or if a
 * network error occurs, serializes the mutation safely into Dexie's syncQueue.
 * Validation/server rejections (4xx) are surfaced immediately and NOT silently swallowed.
 */
export async function mutateWithOfflineFallback(
  req: OfflineMutationRequest,
  options?: {
    fetchImpl?: typeof fetch;
    store?: SyncStoreAdapter;
    isOnline?: boolean;
  }
): Promise<OfflineMutationResult> {
  const fetchFn = options?.fetchImpl ?? fetch;
  const store = options?.store ?? dexieAdapter;
  const idempotencyKey = req.idempotencyKey ?? crypto.randomUUID();
  const online =
    options?.isOnline ??
    (typeof navigator !== "undefined" ? navigator.onLine : true);

  if (!online) {
    await enqueueOfflineMutation({ ...req, idempotencyKey }, store);
    return { queuedOffline: true, responseOk: false, status: 0 };
  }

  try {
    const res = await fetchFn(req.endpoint, {
      method: req.method,
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify(req.payload),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status >= 500) {
        await enqueueOfflineMutation({ ...req, idempotencyKey }, store);
        return { queuedOffline: true, responseOk: false, status: res.status };
      }
      return {
        queuedOffline: false,
        responseOk: false,
        status: res.status,
        data,
        error:
          (data as { error?: string }).error ??
          `Request failed (${res.status})`,
      };
    }

    return {
      queuedOffline: false,
      responseOk: true,
      status: res.status,
      data,
    };
  } catch {
    await enqueueOfflineMutation({ ...req, idempotencyKey }, store);
    return { queuedOffline: true, responseOk: false, status: 0 };
  }
}

export interface ReplaySummary {
  total: number;
  synced: number;
  conflicts: number;
  failed: number;
}

let inFlightReplay: Promise<ReplaySummary> | null = null;

/**
 * Replays queued operations in FIFO order against /api/* using each item's
 * Idempotency-Key header. 2xx removes item; 409/422 marks conflict/failed
 * for explicit user review; network/5xx increments retryCount.
 */
export async function replayOfflineQueue(options?: {
  fetchImpl?: typeof fetch;
  store?: SyncStoreAdapter;
}): Promise<ReplaySummary> {
  if (inFlightReplay && !options?.store && !options?.fetchImpl) {
    return inFlightReplay;
  }

  const run = async (): Promise<ReplaySummary> => {
    const fetchFn = options?.fetchImpl ?? fetch;
    const store = options?.store ?? dexieAdapter;
    const items = await store.listAll();
    const candidates = items.filter(
      (i) => i.status === "pending" || i.status === "syncing"
    );

    let synced = 0;
    let conflicts = 0;
    let failed = 0;

    for (const item of candidates) {
      if (item.id === undefined) continue;
      await store.update(item.id, { status: "syncing" });

      try {
        const res = await fetchFn(item.endpoint, {
          method: item.method,
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": item.idempotencyKey,
          },
          body: JSON.stringify(item.payload),
        });

        if (res.ok) {
          await store.remove(item.id);
          synced++;
          continue;
        }

        const json = (await res.json().catch(() => ({}))) as { error?: string };
        if (
          res.status === 409 ||
          res.status === 422 ||
          res.status === 400 ||
          res.status === 404
        ) {
          await store.update(item.id, {
            status: res.status === 409 ? "conflict" : "failed",
            lastError: json.error ?? `HTTP ${res.status}`,
          });
          conflicts++;
          continue;
        }

        await store.update(item.id, {
          status: "pending",
          retryCount: item.retryCount + 1,
          lastError: json.error ?? `Transient server error (${res.status})`,
        });
        failed++;
      } catch (err) {
        await store.update(item.id, {
          status: "pending",
          retryCount: item.retryCount + 1,
          lastError: err instanceof Error ? err.message : "Network unavailable",
        });
        failed++;
      }
    }

    return {
      total: candidates.length,
      synced,
      conflicts,
      failed,
    };
  };

  if (!options?.store && !options?.fetchImpl) {
    inFlightReplay = run().finally(() => {
      inFlightReplay = null;
    });
    return inFlightReplay;
  }

  return run();
}

export async function listQueuedMutations(
  store: SyncStoreAdapter = dexieAdapter
): Promise<SyncQueueItem[]> {
  return store.listAll();
}

export async function discardQueuedMutation(
  id: number,
  store: SyncStoreAdapter = dexieAdapter
): Promise<void> {
  await store.remove(id);
}

/**
 * Clears locally cached views, pending IndexedDB sync mutations, and dynamic navigation caches
 * when a user clears all workspace data from their profile.
 */
export async function clearOfflineWorkspaceData(): Promise<void> {
  const db = getOfflineDb();
  if (db) {
    await db.syncQueue.clear();
    await db.cachedViews.clear();
  }

  if (typeof window !== "undefined") {
    try {
      if ("caches" in window) {
        const cacheNames = await window.caches.keys();
        const shellKeep = new Set([
          "/offline",
          "/manifest.json",
          "/favicon.ico",
          "/icons/icon-192.png",
          "/icons/icon-512.png",
          "/icons/icon-maskable-192.png",
          "/icons/icon-maskable-512.png",
          "/icons/apple-touch-icon.png",
        ]);
        await Promise.all(
          cacheNames.map(async (cacheName) => {
            const cache = await window.caches.open(cacheName);
            const requests = await cache.keys();
            await Promise.all(
              requests
                .filter((req) => {
                  const pathname = new URL(req.url).pathname;
                  return (
                    !shellKeep.has(pathname) &&
                    !pathname.startsWith("/_next/static/") &&
                    !pathname.startsWith("/icons/")
                  );
                })
                .map((req) => cache.delete(req))
            );
          })
        );
      }
    } catch {
      // Cache API is optional / unavailable in some browser contexts
    }

    window.dispatchEvent(new Event("lifeos:queue-updated"));
  }
}
