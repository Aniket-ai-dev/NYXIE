"use client";

import { useState } from "react";
import { AlertTriangle, Download } from "lucide-react";
import type { SyncQueueItem } from "@/lib/offline/db";
import {
  resolveConflictKeepServer,
  resolveConflictOverwriteMine,
} from "@/lib/offline/sync-engine";
import {
  BrutalBottomSheet,
  Button,
  StatusBanner,
} from "@/components/ui/primitives";

export function SyncConflictDrawer({
  open,
  onClose,
  conflicts,
  onResolved,
}: {
  open: boolean;
  onClose: () => void;
  conflicts: SyncQueueItem[];
  onResolved: () => Promise<void> | void;
}) {
  const [confirmOverwriteId, setConfirmOverwriteId] = useState<number | null>(
    null
  );
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");

  function downloadConflictCopy(item: SyncQueueItem) {
    const payload = {
      exportedAt: new Date().toISOString(),
      entityType: item.entityType,
      endpoint: item.endpoint,
      method: item.method,
      title: item.title,
      localPatch: item.conflictDetail?.clientPatch ?? item.payload,
      serverVersion: item.conflictDetail?.serverVersion ?? null,
      changedFields: item.conflictDetail?.changedFields ?? [],
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nyxie-conflict-${item.entityType}-${item.id ?? "copy"}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setAnnouncement(`Downloaded conflict copy for ${item.title}.`);
  }

  async function handleKeepServer(item: SyncQueueItem) {
    if (item.id === undefined) return;
    setBusyId(item.id);
    setError(null);
    try {
      await resolveConflictKeepServer(item.id);
      setAnnouncement(`Kept server version for ${item.title}.`);
      await onResolved();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not discard local edit."
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleOverwriteConfirmed(item: SyncQueueItem) {
    if (item.id === undefined) return;
    const freshUpdatedAt =
      typeof item.conflictDetail?.serverVersion?.updated_at === "string"
        ? item.conflictDetail.serverVersion.updated_at
        : null;
    if (!freshUpdatedAt) {
      setError(
        "Server timestamp unavailable. Save a copy and re-apply your edit after refreshing."
      );
      return;
    }
    setBusyId(item.id);
    setError(null);
    try {
      await resolveConflictOverwriteMine(item, freshUpdatedAt);
      setConfirmOverwriteId(null);
      setAnnouncement(`Re-queued your version of ${item.title} to sync.`);
      await onResolved();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not re-queue local edit."
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <BrutalBottomSheet
      open={open}
      onClose={onClose}
      title="Sync Conflict Review"
    >
      <div className="space-y-4">
        <div className="sr-only" role="status" aria-live="polite">
          {announcement}
        </div>
        <p className="text-xs text-[var(--text-secondary)]">
          One or more offline edits conflicted with newer changes on the server.
          Nothing has been overwritten silently. Choose how to resolve each item.
        </p>
        {error ? <StatusBanner tone="error" message={error} /> : null}

        {conflicts.length === 0 ? (
          <p className="text-sm font-semibold text-[var(--text-muted)]">
            No pending sync conflicts.
          </p>
        ) : (
          <ul className="space-y-3">
            {conflicts.map((item) => {
              const id = item.id ?? -1;
              const server = item.conflictDetail?.serverVersion;
              const local = item.conflictDetail?.clientPatch ?? item.payload;
              const changed = item.conflictDetail?.changedFields ?? [];
              const hasFreshVersion = typeof server?.updated_at === "string";

              return (
                <li
                  key={item.id ?? item.idempotencyKey}
                  className="rounded-2xl border-2 border-[#111111] bg-[var(--surface-elevated)] p-3.5 space-y-2.5"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#111111]"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-extrabold truncate">
                        {item.title}
                      </p>
                      <p className="text-[11px] font-semibold text-[var(--text-muted)]">
                        {item.entityType} · {item.method} {item.endpoint}
                      </p>
                      {changed.length > 0 ? (
                        <p className="mt-1 text-[11px] font-bold">
                          Changed fields: {changed.join(", ")}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2 text-[11px]">
                    <div className="rounded-xl border border-[var(--border-ink)] bg-[var(--surface-card)] p-2">
                      <p className="font-extrabold uppercase mb-1">
                        Server Version
                      </p>
                      <pre className="max-h-28 overflow-auto whitespace-pre-wrap break-words font-mono text-[10px]">
                        {server
                          ? JSON.stringify(server, null, 2)
                          : "Unavailable"}
                      </pre>
                    </div>
                    <div className="rounded-xl border border-[var(--border-ink)] bg-[#FDFD96] text-[#111111] p-2">
                      <p className="font-extrabold uppercase mb-1">
                        Your Local Edit
                      </p>
                      <pre className="max-h-28 overflow-auto whitespace-pre-wrap break-words font-mono text-[10px]">
                        {JSON.stringify(local, null, 2)}
                      </pre>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={busyId === id}
                      onClick={() => handleKeepServer(item)}
                    >
                      Keep Server
                    </Button>
                    {confirmOverwriteId !== id ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        disabled={busyId === id || !hasFreshVersion}
                        onClick={() => setConfirmOverwriteId(id)}
                      >
                        Overwrite with Mine
                      </Button>
                    ) : (
                      <span className="inline-flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="danger"
                          disabled={busyId === id}
                          onClick={() => handleOverwriteConfirmed(item)}
                        >
                          Confirm Overwrite
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setConfirmOverwriteId(null)}
                        >
                          Cancel
                        </Button>
                      </span>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => downloadConflictCopy(item)}
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      Save Copy / Export
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </BrutalBottomSheet>
  );
}
