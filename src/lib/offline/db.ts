import Dexie, { type Table } from "dexie";

export type SyncQueueStatus = "pending" | "syncing" | "conflict" | "failed";

export interface SyncQueueItem {
  id?: number;
  idempotencyKey: string;
  endpoint: string;
  method: "POST" | "PATCH" | "DELETE";
  payload: Record<string, unknown>;
  entityType: "transaction" | "task" | "shopping_item";
  title: string;
  status: SyncQueueStatus;
  retryCount: number;
  lastError: string | null;
  createdAt: string;
}

export interface CachedUiView {
  key: string;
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
