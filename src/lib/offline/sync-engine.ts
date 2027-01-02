import { NYXIE_QUEUE_UPDATED_EVENT } from "@/lib/constants";
import { clearAllFocusSessions } from "@/lib/focus/session";
import {
  getOfflineDb,
  type SyncConflictDetail,
  type SyncQueueItem,
} from "./db";

export const OFFLINE_MAX_RETRIES = 5;
const BASE_BACKOFF_MS = 2_000;
export const SYNC_LEASE_DURATION_MS = 30_000;
const SYNC_LOCK_NAME = "nyxie-sync-replay";
const SYNC_CHANNEL_NAME = "nyxie-sync";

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

function notifyQueueChanged(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(NYXIE_QUEUE_UPDATED_EVENT));
  try {
    if ("BroadcastChannel" in window) {
      const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
      ch.postMessage({ type: "queue-updated", ts: Date.now() });
      ch.close();
    }
  } catch {
    // BroadcastChannel is optional across older browsers
  }
}

export function subscribeCrossTabSyncUpdates(callback: () => void): () => void {
  if (typeof window === "undefined" || !("BroadcastChannel" in window)) {
    return () => {};
  }
  try {
    const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
    ch.onmessage = () => callback();
    return () => ch.close();
  } catch {
    return () => {};
  }
}

export interface OfflineMutationRequest {
  endpoint: string;
  method: "POST" | "PATCH" | "DELETE";
  payload: Record<string, unknown>;
  entityType: SyncQueueItem["entityType"];
  title: string;
  idempotencyKey?: string;
  ownerUserId?: string;
  expectedUpdatedAt?: string;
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
  const payload =
    req.method === "PATCH" &&
    req.expectedUpdatedAt &&
    req.payload.expected_updated_at === undefined
      ? { ...req.payload, expected_updated_at: req.expectedUpdatedAt }
      : req.payload;

  const item: Omit<SyncQueueItem, "id"> = {
    idempotencyKey: req.idempotencyKey ?? crypto.randomUUID(),
    endpoint: req.endpoint,
    method: req.method,
    payload,
    entityType: req.entityType,
    title: req.title,
    ownerUserId,
    expectedUpdatedAt: req.expectedUpdatedAt,
    status: ownerUserId ? "pending" : "quarantined",
    retryCount: 0,
    lastError: ownerUserId
      ? null
      : "Cannot verify owning account for offline item.",
    createdAt: new Date().toISOString(),
  };
  const id = await store.add(item);
  notifyQueueChanged();
  return { ...item, id };
}

/**
 * Attempts a live idempotent /api/* call when online; if offline or if a
 * network/5xx error occurs, serializes the mutation safely into Dexie's syncQueue.
 * Validation/server rejections (4xx) are surfaced immediately and NOT silently swallowed.
 * Savings wallet-to-wallet transfers are strictly online-only (callers must NOT pass them here).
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

  if (req.endpoint.startsWith("/api/savings/") && req.endpoint.includes("/contribute")) {
    return {
      queuedOffline: false,
      responseOk: false,
      status: 0,
      error: "Savings transfers require an active internet connection.",
    };
  }

  const effectivePayload =
    req.method === "PATCH" &&
    req.expectedUpdatedAt &&
    req.payload.expected_updated_at === undefined
      ? { ...req.payload, expected_updated_at: req.expectedUpdatedAt }
      : req.payload;

  if (!online) {
    await enqueueOfflineMutation(
      { ...req, payload: effectivePayload, idempotencyKey },
      store
    );
    return { queuedOffline: true, responseOk: false, status: 0 };
  }

  try {
    const res = await fetchFn(req.endpoint, {
      method: req.method,
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: req.method === "DELETE" ? undefined : JSON.stringify(effectivePayload),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status >= 500) {
        await enqueueOfflineMutation(
          { ...req, payload: effectivePayload, idempotencyKey },
          store
        );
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
    await enqueueOfflineMutation(
      { ...req, payload: effectivePayload, idempotencyKey },
      store
    );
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

async function withCrossTabLock<T>(
  useLock: boolean,
  fn: () => Promise<T>
): Promise<T> {
  if (
    useLock &&
    typeof navigator !== "undefined" &&
    "locks" in navigator &&
    typeof navigator.locks?.request === "function"
  ) {
    return navigator.locks.request(SYNC_LOCK_NAME, { ifAvailable: true }, async (lock) => {
      if (!lock) {
        return {
          total: 0,
          synced: 0,
          conflicts: 0,
          failed: 0,
          authRequired: 0,
          quarantined: 0,
        } as unknown as T;
      }
      return fn();
    });
  }
  return fn();
}

/**
 * Replays queued operations bound to `activeUserId` in FIFO order:
 * - Multi-tab serialized via `navigator.locks.request("nyxie-sync-replay")` + fallback `syncLeaseUntilMs`.
 * - Stale `"syncing"` rows whose lease expired are safely reclaimed reusing their ORIGINAL idempotencyKey.
 * - HTTP 401/403 pauses replay immediately (`auth_required`).
 * - HTTP 409 captures `serverVersion`/`clientPatch`/`changedFields` for the Sync Conflict Drawer.
 * - HTTP 400/404/422/429 fail terminally (no infinite retry loops).
 * - Transient network/5xx errors retry up to 5 times with 2/4/8/16/32s backoff.
 */
export async function replayOfflineQueue(options?: {
  fetchImpl?: typeof fetch;
  store?: SyncStoreAdapter;
  activeUserId?: string;
  nowMs?: number;
  leaseDurationMs?: number;
}): Promise<ReplaySummary> {
  const isCustomTest = Boolean(options?.store || options?.fetchImpl);
  if (inFlightReplay && !isCustomTest) {
    return inFlightReplay;
  }

  const run = async (): Promise<ReplaySummary> => {
    const fetchFn = options?.fetchImpl ?? fetch;
    const store = options?.store ?? dexieAdapter;
    const currentUserId = options?.activeUserId ?? getActiveBrowserUserId();
    const nowMs = options?.nowMs ?? Date.now();
    const leaseDurationMs = options?.leaseDurationMs ?? SYNC_LEASE_DURATION_MS;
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
        if (item.status === "conflict") conflicts++;
        continue;
      }

      // Skip items currently leased by another active tab
      if (
        item.status === "syncing" &&
        item.syncLeaseUntilMs !== undefined &&
        item.syncLeaseUntilMs > nowMs
      ) {
        continue;
      }

      // Quarantine legacy v1 items without ownerUserId rather than guessing ownership.
      if (!item.ownerUserId) {
        await store.update(item.id, {
          status: "quarantined",
          syncLeaseUntilMs: undefined,
          attemptId: undefined,
          lastError:
            "Offline item has no owner identity and cannot be synced automatically.",
        });
        quarantined++;
        continue;
      }

      if (!currentUserId || item.ownerUserId !== currentUserId) {
        continue;
      }

      if (item.nextRetryAtMs && item.nextRetryAtMs > nowMs) {
        continue;
      }

      considered++;
      const attemptId = crypto.randomUUID();
      await store.update(item.id, {
        status: "syncing",
        attemptId,
        syncLeaseUntilMs: nowMs + leaseDurationMs,
      });

      const bodyObj =
        item.method === "PATCH" &&
        item.expectedUpdatedAt &&
        item.payload.expected_updated_at === undefined
          ? { ...item.payload, expected_updated_at: item.expectedUpdatedAt }
          : item.payload;

      try {
        const res = await fetchFn(item.endpoint, {
          method: item.method,
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": item.idempotencyKey,
          },
          body: item.method === "DELETE" ? undefined : JSON.stringify(bodyObj),
        });

        if (res.ok) {
          await store.remove(item.id);
          synced++;
          continue;
        }

        const json = (await res.json().catch(() => ({}))) as {
          error?: string;
          code?: string;
          serverVersion?: Record<string, unknown>;
          clientPatch?: Record<string, unknown>;
          changedFields?: string[];
        };

        if (res.status === 401 || res.status === 403) {
          await store.update(item.id, {
            status: "auth_required",
            syncLeaseUntilMs: undefined,
            attemptId: undefined,
            lastError: "Sign in required to sync offline items.",
          });
          authRequired++;
          break;
        }

        if (res.status === 409) {
          const conflictDetail: SyncConflictDetail | undefined =
            json.serverVersion && typeof json.serverVersion === "object"
              ? {
                  serverVersion: json.serverVersion,
                  clientPatch: json.clientPatch ?? item.payload,
                  changedFields: Array.isArray(json.changedFields)
                    ? json.changedFields
                    : [],
                }
              : undefined;

          await store.update(item.id, {
            status: "conflict",
            syncLeaseUntilMs: undefined,
            attemptId: undefined,
            conflictDetail,
            lastError:
              json.error ??
              "This record changed on another device. Review conflict before saving.",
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
            syncLeaseUntilMs: undefined,
            attemptId: undefined,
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
            syncLeaseUntilMs: undefined,
            attemptId: undefined,
            lastError: `Stopped after ${OFFLINE_MAX_RETRIES} retries (${res.status}).`,
          });
        } else {
          const delayMs = BASE_BACKOFF_MS * 2 ** (nextRetry - 1);
          await store.update(item.id, {
            status: "pending",
            retryCount: nextRetry,
            nextRetryAtMs: nowMs + delayMs,
            syncLeaseUntilMs: undefined,
            attemptId: undefined,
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
            syncLeaseUntilMs: undefined,
            attemptId: undefined,
            lastError: `Stopped after ${OFFLINE_MAX_RETRIES} network failures.`,
          });
        } else {
          const delayMs = BASE_BACKOFF_MS * 2 ** (nextRetry - 1);
          await store.update(item.id, {
            status: "pending",
            retryCount: nextRetry,
            nextRetryAtMs: nowMs + delayMs,
            syncLeaseUntilMs: undefined,
            attemptId: undefined,
            lastError:
              err instanceof Error ? err.message : "Network unavailable",
          });
        }
        failed++;
      }
    }

    if (!isCustomTest) {
      notifyQueueChanged();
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

  if (!isCustomTest) {
    inFlightReplay = withCrossTabLock(true, run).finally(() => {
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
        syncLeaseUntilMs: undefined,
        attemptId: undefined,
        lastError: null,
        nextRetryAtMs: undefined,
      });
    }
  }
  notifyQueueChanged();
}

export async function resolveConflictKeepServer(
  id: number,
  store: SyncStoreAdapter = dexieAdapter
): Promise<void> {
  await store.remove(id);
  notifyQueueChanged();
}

/**
 * Re-queues a conflicted mutation strictly AFTER explicit user confirmation,
 * binding the fresh server `updated_at` timestamp and minting a new idempotency key.
 */
export async function resolveConflictOverwriteMine(
  item: SyncQueueItem,
  freshServerUpdatedAt: string,
  store: SyncStoreAdapter = dexieAdapter
): Promise<void> {
  if (item.id === undefined) return;
  const nextPayload = {
    ...item.payload,
    expected_updated_at: freshServerUpdatedAt,
  };
  await store.update(item.id, {
    status: "pending",
    idempotencyKey: crypto.randomUUID(),
    expectedUpdatedAt: freshServerUpdatedAt,
    payload: nextPayload,
    conflictDetail: undefined,
    syncLeaseUntilMs: undefined,
    attemptId: undefined,
    retryCount: 0,
    nextRetryAtMs: undefined,
    lastError: null,
  });
  notifyQueueChanged();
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
  notifyQueueChanged();
}

/**
 * Clears locally cached views, pending IndexedDB sync mutations, Focus Mode
 * sessions, user-specific sessionStorage markers (FIX-026), and non-shell caches.
 */
export async function clearOfflineWorkspaceData(): Promise<void> {
  const db = getOfflineDb();
  if (db) {
    await db.syncQueue.clear();
    await db.cachedViews.clear();
  }
  clearAllFocusSessions();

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

    notifyQueueChanged();
  }
}
