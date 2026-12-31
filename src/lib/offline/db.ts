import Dexie, { type Table } from "dexie";

export type SyncQueueStatus =
  | "pending"
  | "syncing"
  | "conflict"
  | "failed"
  | "auth_required"
  | "quarantined";

export interface SyncQueueItem {
  id?: number;
  idempotencyKey: string;
  endpoint: string;
  method: "POST" | "PATCH" | "DELETE";
  payload: Record<string, unknown>;
  entityType: "transaction" | "task" | "shopping_item";
  title: string;
  /** Bound to the user ID that queued the item; legacy v1 items lack this and are quarantined. */
  ownerUserId?: string;
  status: SyncQueueStatus;
  retryCount: number;
  nextRetryAtMs?: number;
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
