"use client";

import {
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { RefreshCw, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { NYXIE_QUEUE_UPDATED_EVENT } from "@/lib/constants";
import type { SyncQueueItem } from "@/lib/offline/db";
import {
  discardQueuedMutation,
  listQueuedMutations,
  replayOfflineQueue,
  resumeAuthRequiredMutations,
  subscribeCrossTabSyncUpdates,
} from "@/lib/offline/sync-engine";
import { SyncConflictDrawer } from "./SyncConflictDrawer";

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

export function OfflineSyncBanner({ userId }: { userId?: string }) {
  const router = useRouter();
  const online = useSyncExternalStore(
    subscribeOnlineStatus,
    getOnlineSnapshot,
    getOnlineServerSnapshot
  );
  const [queue, setQueue] = useState<SyncQueueItem[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [conflictDrawerOpen, setConflictDrawerOpen] = useState(false);

  const refreshQueue = useCallback(async () => {
    const items = await listQueuedMutations();
    setQueue(
      items.filter(
        (item) =>
          !item.ownerUserId ||
          !userId ||
          item.ownerUserId === userId
      )
    );
  }, [userId]);

  const runSync = useCallback(async () => {
    setSyncing(true);
    try {
      const summary = await replayOfflineQueue({ activeUserId: userId });
      await refreshQueue();
      if (summary.authRequired > 0) {
        setSyncMessage("Sign in required to sync offline items.");
      } else if (summary.synced > 0) {
        setSyncMessage(`Synced ${summary.synced} offline item(s).`);
        router.refresh();
      } else if (summary.quarantined > 0) {
        setSyncMessage(
          `${summary.quarantined} offline item(s) were quarantined because their owning account could not be verified.`
        );
      } else if (summary.conflicts > 0) {
        setSyncMessage(
          `${summary.conflicts} offline item(s) could not sync and need review.`
        );
      }
    } finally {
      setSyncing(false);
    }
  }, [refreshQueue, router, userId]);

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
      if (!cancelled) {
        setQueue(
          items.filter(
            (item) =>
              !item.ownerUserId ||
              !userId ||
              item.ownerUserId === userId
          )
        );
      }
    });

    const onOnline = () => {
      void runSync();
    };
    const onQueueChanged = () => {
      void refreshQueue();
    };

    window.addEventListener("online", onOnline);
    window.addEventListener(NYXIE_QUEUE_UPDATED_EVENT, onQueueChanged);
    const unsubBroadcast = subscribeCrossTabSyncUpdates(onQueueChanged);

    return () => {
      cancelled = true;
      window.removeEventListener("online", onOnline);
      window.removeEventListener(NYXIE_QUEUE_UPDATED_EVENT, onQueueChanged);
      unsubBroadcast();
    };
  }, [refreshQueue, runSync, userId]);

  const conflictItems = queue.filter((item) => item.status === "conflict");
  const hasAuthRequired = queue.some((item) => item.status === "auth_required");
  const hasQuarantined = queue.some((item) => item.status === "quarantined");

  if (online && queue.length === 0 && !syncMessage) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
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
              : hasAuthRequired
                ? "Sign in required to sync offline items."
                : syncMessage ??
                  (hasQuarantined
                    ? `${queue.length} offline item(s) need ownership review`
                    : `${queue.length} queued offline change(s)`)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {online && hasAuthRequired ? (
            <>
              <Link
                href="/login"
                className="inline-flex min-h-[36px] items-center rounded-xl border-2 border-[#111111] bg-[#FFFDF7] px-3 text-xs font-extrabold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#FFDB58]"
              >
                Sign in
              </Link>
              {userId ? (
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  disabled={syncing}
                  onClick={async () => {
                    await resumeAuthRequiredMutations(userId);
                    await runSync();
                  }}
                >
                  {syncing ? "Syncing..." : "Resume sync"}
                </Button>
              ) : null}
            </>
          ) : null}
          {conflictItems.length > 0 ? (
            <Button
              type="button"
              size="sm"
              variant="danger"
              onClick={() => setConflictDrawerOpen(true)}
            >
              Review {conflictItems.length} Conflict{conflictItems.length === 1 ? "" : "s"}
            </Button>
          ) : null}
          {online && !hasAuthRequired && queue.some((i) => i.status === "pending") ? (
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
      <SyncConflictDrawer
        open={conflictDrawerOpen}
        onClose={() => setConflictDrawerOpen(false)}
        conflicts={conflictItems}
        onResolved={async () => {
          await refreshQueue();
          router.refresh();
        }}
      />
    </div>
  );
}
