"use client";

import {
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import type { SyncQueueItem } from "@/lib/offline/db";
import {
  discardQueuedMutation,
  listQueuedMutations,
  replayOfflineQueue,
} from "@/lib/offline/sync-engine";

function subscribeOnlineStatus(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getOnlineSnapshot() {
  return navigator.onLine;
}

function getOnlineServerSnapshot() {
  return true;
}

export function OfflineSyncBanner() {
  const router = useRouter();
  const online = useSyncExternalStore(
    subscribeOnlineStatus,
    getOnlineSnapshot,
    getOnlineServerSnapshot
  );
  const [queue, setQueue] = useState<SyncQueueItem[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const refreshQueue = useCallback(async () => {
    const items = await listQueuedMutations();
    setQueue(items);
  }, []);

  const runSync = useCallback(async () => {
    setSyncing(true);
    try {
      const summary = await replayOfflineQueue();
      await refreshQueue();
      if (summary.synced > 0) {
        setSyncMessage(`Synced ${summary.synced} offline item(s).`);
        router.refresh();
      } else if (summary.conflicts > 0) {
        setSyncMessage(
          `${summary.conflicts} offline item(s) could not sync and need review.`
        );
      }
    } finally {
      setSyncing(false);
    }
  }, [refreshQueue, router]);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      const shouldRegisterSw =
        process.env.NODE_ENV === "production" ||
        process.env.NEXT_PUBLIC_ENABLE_DEV_SW === "1";
      if (shouldRegisterSw) {
        navigator.serviceWorker
          .register("/sw.js", { scope: "/" })
          .then((reg) => {
            reg.update().catch(() => {
              // Non-fatal update check failure
            });
          })
          .catch((err) => {
            console.warn(
              "[pwa] Service worker registration failed:",
              err instanceof Error ? err.message : String(err)
            );
          });
      } else {
        // Prevent stale dev JS/CSS chunk caching in next dev unless opted in via NEXT_PUBLIC_ENABLE_DEV_SW=1
        navigator.serviceWorker
          .getRegistrations()
          .then((regs) => Promise.all(regs.map((r) => r.unregister())))
          .catch(() => {});
        if ("caches" in window) {
          caches
            .keys()
            .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
            .catch(() => {});
        }
      }
    }

    let cancelled = false;
    void listQueuedMutations().then((items) => {
      if (!cancelled) setQueue(items);
    });

    const onOnline = () => {
      void runSync();
    };
    const onQueueChanged = () => {
      void refreshQueue();
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("lifeos:queue-updated", onQueueChanged);

    return () => {
      cancelled = true;
      window.removeEventListener("online", onOnline);
      window.removeEventListener("lifeos:queue-updated", onQueueChanged);
    };
  }, [refreshQueue, runSync]);

  if (online && queue.length === 0 && !syncMessage) {
    return null;
  }

  return (
    <div
      role="status"
      className="rounded-[18px] border-2 border-[#111111] bg-[#FDFD96] px-4 py-3 text-sm text-[#111111] shadow-[3px_3px_0_#111111]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {!online ? (
            <WifiOff className="h-4 w-4 text-[#111111] shrink-0" />
          ) : (
            <RefreshCw className="h-4 w-4 text-[#111111] shrink-0" />
          )}
          <span className="font-bold">
            {!online
              ? "Offline mode — drafts save locally in IndexedDB"
              : syncMessage ?? `${queue.length} queued offline change(s)`}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {online && queue.length > 0 ? (
            <Button
              type="button"
              size="sm"
              variant="primary"
              disabled={syncing}
              onClick={runSync}
            >
              {syncing ? "Syncing..." : `Sync ${queue.length} item(s)`}
            </Button>
          ) : null}
          {syncMessage && queue.length === 0 ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setSyncMessage(null)}
            >
              Dismiss
            </Button>
          ) : null}
        </div>
      </div>

      {queue.length > 0 ? (
        <ul className="mt-2.5 space-y-1.5 border-t-2 border-[#111111]/20 pt-2 text-xs text-[#111111]">
          {queue.map((item) => (
            <li
              key={item.id ?? item.idempotencyKey}
              className="flex flex-wrap items-center justify-between gap-2"
            >
              <span>
                <strong>[{item.status}]</strong> {item.title}
                {item.lastError ? ` — ${item.lastError}` : ""}
              </span>
              {item.id !== undefined ? (
                <button
                  type="button"
                  onClick={async () => {
                    await discardQueuedMutation(item.id!);
                    await refreshQueue();
                  }}
                  className="font-extrabold text-[#111111] underline cursor-pointer"
                >
                  Discard
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
