import { getOfflineDb, type SyncQueueItem } from "./db";

export const OFFLINE_MAX_RETRIES = 5;
const BASE_BACKOFF_MS = 2_000;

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
  ownerUserId?: string;
}

export interface OfflineMutationResult {
  queuedOffline: boolean;
  responseOk: boolean;
  status: number;
  data?: unknown;
  error?: string;
}

function getActiveBrowserUserId(): string | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as unknown as { __nyxieActiveUserId?: string })
    .__nyxieActiveUserId;
}

export async function enqueueOfflineMutation(
  req: OfflineMutationRequest,
  store: SyncStoreAdapter = dexieAdapter
): Promise<SyncQueueItem> {
  const ownerUserId = req.ownerUserId ?? getActiveBrowserUserId();
  const item: Omit<SyncQueueItem, "id"> = {
    idempotencyKey: req.idempotencyKey ?? crypto.randomUUID(),
    endpoint: req.endpoint,
    method: req.method,
    payload: req.payload,
    entityType: req.entityType,
    title: req.title,
    ownerUserId,
    status: ownerUserId ? "pending" : "quarantined",
    retryCount: 0,
    lastError: ownerUserId
      ? null
      : "Cannot verify owning account for offline item.",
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
  authRequired: number;
  quarantined: number;
}

let inFlightReplay: Promise<ReplaySummary> | null = null;

/**
 * Replays queued operations bound to `activeUserId` in FIFO order (FIX-015).
 * - Legacy or owner-less items are quarantined rather than guessed.
 * - Items belonging to a different user are never replayed.
 * - HTTP 401/403 pauses replay immediately with status `auth_required`.
 * - Permanent 4xx (`400`/`404`/`409`/`422`/`429`) never loop forever.
 * - Transient network / `5xx` errors apply bounded exponential backoff.
 */
export async function replayOfflineQueue(options?: {
  fetchImpl?: typeof fetch;
  store?: SyncStoreAdapter;
  activeUserId?: string;
  nowMs?: number;
}): Promise<ReplaySummary> {
  if (inFlightReplay && !options?.store && !options?.fetchImpl) {
    return inFlightReplay;
  }

  const run = async (): Promise<ReplaySummary> => {
    const fetchFn = options?.fetchImpl ?? fetch;
    const store = options?.store ?? dexieAdapter;
    const currentUserId = options?.activeUserId ?? getActiveBrowserUserId();
    const nowMs = options?.nowMs ?? Date.now();
    const items = await store.listAll();

    let synced = 0;
    let conflicts = 0;
    let failed = 0;
    let authRequired = 0;
    let quarantined = 0;
    let considered = 0;

    for (const item of items) {
      if (item.id === undefined) continue;
      if (item.status !== "pending" && item.status !== "syncing") {
        if (item.status === "auth_required") authRequired++;
        if (item.status === "quarantined") quarantined++;
        continue;
      }

      // Quarantine legacy v1 items that have no ownerUserId rather than guessing ownership.
      if (!item.ownerUserId) {
        await store.update(item.id, {
          status: "quarantined",
          lastError:
            "Offline item has no owner identity and cannot be synced automatically.",
        });
        quarantined++;
        continue;
      }

      // Strictly block replaying queued mutations when active user is unknown or mismatched.
      if (!currentUserId || item.ownerUserId !== currentUserId) {
        continue;
      }

      // Respect exponential backoff window for transient retries.
      if (item.nextRetryAtMs && item.nextRetryAtMs > nowMs) {
        continue;
      }

      considered++;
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

        // Pause immediately on auth/authorization failures (do NOT retry forever).
        if (res.status === 401 || res.status === 403) {
          await store.update(item.id, {
            status: "auth_required",
            lastError: "Sign in required to sync offline items.",
          });
          authRequired++;
          break;
        }

        if (res.status === 409) {
          await store.update(item.id, {
            status: "conflict",
            lastError: json.error ?? "Conflict (HTTP 409)",
          });
          conflicts++;
          continue;
        }

        if (
          res.status === 422 ||
          res.status === 400 ||
          res.status === 404 ||
          res.status === 429
        ) {
          await store.update(item.id, {
            status: "failed",
            lastError: json.error ?? `HTTP ${res.status}`,
          });
          failed++;
          continue;
        }

        const nextRetry = item.retryCount + 1;
        if (nextRetry >= OFFLINE_MAX_RETRIES) {
          await store.update(item.id, {
            status: "failed",
            retryCount: nextRetry,
            lastError: `Stopped after ${OFFLINE_MAX_RETRIES} retries (${res.status}).`,
          });
        } else {
          const delayMs = BASE_BACKOFF_MS * 2 ** (nextRetry - 1);
          await store.update(item.id, {
            status: "pending",
            retryCount: nextRetry,
            nextRetryAtMs: nowMs + delayMs,
            lastError: json.error ?? `Transient server error (${res.status})`,
          });
        }
        failed++;
      } catch (err) {
        const nextRetry = item.retryCount + 1;
        if (nextRetry >= OFFLINE_MAX_RETRIES) {
          await store.update(item.id, {
            status: "failed",
            retryCount: nextRetry,
            lastError: `Stopped after ${OFFLINE_MAX_RETRIES} network failures.`,
          });
        } else {
          const delayMs = BASE_BACKOFF_MS * 2 ** (nextRetry - 1);
          await store.update(item.id, {
            status: "pending",
            retryCount: nextRetry,
            nextRetryAtMs: nowMs + delayMs,
            lastError:
              err instanceof Error ? err.message : "Network unavailable",
          });
        }
        failed++;
      }
    }

    return {
      total: considered,
      synced,
      conflicts,
      failed,
      authRequired,
      quarantined,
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

export async function resumeAuthRequiredMutations(
  activeUserId: string,
  store: SyncStoreAdapter = dexieAdapter
): Promise<void> {
  const items = await store.listAll();
  for (const item of items) {
    if (
      item.id !== undefined &&
      item.status === "auth_required" &&
      item.ownerUserId === activeUserId
    ) {
      await store.update(item.id, {
        status: "pending",
        lastError: null,
        nextRetryAtMs: undefined,
      });
    }
  }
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
 * Clears locally cached views, pending IndexedDB sync mutations, user-specific
 * sessionStorage markers (FIX-026), and all non-shell Cache Storage entries.
 */
export async function clearOfflineWorkspaceData(): Promise<void> {
  const db = getOfflineDb();
  if (db) {
    await db.syncQueue.clear();
    await db.cachedViews.clear();
  }

  if (typeof window !== "undefined") {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.sessionStorage.length; i++) {
        const key = window.sessionStorage.key(i);
        if (
          key &&
          (key.startsWith("nyxe_welcome_tour_done:") ||
            key.startsWith("nyxe_welcome_tour_state:"))
        ) {
          keysToRemove.push(key);
        }
      }
      for (const k of keysToRemove) {
        window.sessionStorage.removeItem(k);
      }
    } catch {
      // Ignore restricted sessionStorage contexts
    }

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
