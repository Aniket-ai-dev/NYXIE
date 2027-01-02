import Dexie, { type Table } from "dexie";

export type SyncQueueStatus =
  | "pending"
  | "syncing"
  | "conflict"
  | "failed"
  | "auth_required"
  | "quarantined";

export type SyncEntityType =
  | "transaction"
  | "task"
  | "shopping_item"
  | "daily_log"
  | "habit_log"
  | "goal";

export interface SyncConflictDetail {
  serverVersion: Record<string, unknown>;
  clientPatch: Record<string, unknown>;
  changedFields: string[];
}

export interface SyncQueueItem {
  id?: number;
  idempotencyKey: string;
  endpoint: string;
  method: "POST" | "PATCH" | "DELETE";
  payload: Record<string, unknown>;
  entityType: SyncEntityType;
  title: string;
  /** Bound to the user ID that queued the item; legacy v1 items lack this and are quarantined. */
  ownerUserId?: string;
  status: SyncQueueStatus;
  retryCount: number;
  nextRetryAtMs?: number;
  /** v3 multi-tab lease expiry epoch ms while status === "syncing". */
  syncLeaseUntilMs?: number;
  /** v3 unique attempt identifier for observability and stale lease recovery. */
  attemptId?: string;
  /** v3 optimistic concurrency timestamp for PATCH conflict detection. */
  expectedUpdatedAt?: string;
  /** v3 captured 409 EDIT_CONFLICT details for the Sync Conflict Drawer. */
  conflictDetail?: SyncConflictDetail;
  lastError: string | null;
  createdAt: string;
}

export interface CachedUiView {
  key: string;
  ownerUserId?: string;
  updatedAt: string;
  data: unknown;
}

class LifeOSOfflineDatabase extends Dexie {
  syncQueue!: Table<SyncQueueItem, number>;
  cachedViews!: Table<CachedUiView, string>;

  constructor() {
    super("lifeos_offline_db");
    this.version(1).stores({
      syncQueue: "++id, idempotencyKey, status, entityType, createdAt",
      cachedViews: "key, updatedAt",
    });
    // Version 2 binds queued mutations to ownerUserId and quarantines legacy ownerless rows.
    this.version(2)
      .stores({
        syncQueue:
          "++id, idempotencyKey, ownerUserId, status, entityType, createdAt",
        cachedViews: "key, ownerUserId, updatedAt",
      })
      .upgrade((tx) => {
        return tx
          .table("syncQueue")
          .toCollection()
          .modify((item: SyncQueueItem) => {
            if (!item.ownerUserId && item.status !== "quarantined") {
              item.status = "quarantined";
              item.lastError =
                "Legacy offline item has no owner identity and was quarantined. Please review or discard.";
            }
          });
      });
    // Version 3 adds lease fencing & optimistic concurrency tracking fields.
    this.version(3).stores({
      syncQueue:
        "++id, idempotencyKey, ownerUserId, status, entityType, syncLeaseUntilMs, createdAt",
      cachedViews: "key, ownerUserId, updatedAt",
    });
  }
}

let dbInstance: LifeOSOfflineDatabase | null = null;

export function getOfflineDb(): LifeOSOfflineDatabase | null {
  if (typeof window === "undefined" || typeof indexedDB === "undefined") {
    return null;
  }
  if (!dbInstance) {
    dbInstance = new LifeOSOfflineDatabase();
  }
  return dbInstance;
}

export async function putCachedView(
  key: string,
  ownerUserId: string,
  data: unknown
): Promise<void> {
  const db = getOfflineDb();
  if (!db) return;
  await db.cachedViews.put({
    key: `${ownerUserId}:${key}`,
    ownerUserId,
    updatedAt: new Date().toISOString(),
    data,
  });
}

export async function getCachedView<T>(
  key: string,
  ownerUserId: string
): Promise<CachedUiView & { data: T } | null> {
  const db = getOfflineDb();
  if (!db) return null;
  const row = await db.cachedViews.get(`${ownerUserId}:${key}`);
  if (!row || row.ownerUserId !== ownerUserId) return null;
  return row as CachedUiView & { data: T };
}
