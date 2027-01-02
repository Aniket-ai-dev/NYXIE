"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ShieldAlert } from "lucide-react";
import { NYXIE_QUEUE_UPDATED_EVENT } from "@/lib/constants";
import type { CriticalAlertItem } from "@/lib/dashboard/widgets";
import { listQueuedMutations } from "@/lib/offline/sync-engine";

/**
 * Non-hideable critical alert strip rendered inside AppShell independently
 * of dashboard_widgets personalization preferences.
 */
export function CriticalAlertsStrip({
  userId,
  serverAlerts,
}: {
  userId?: string;
  serverAlerts: CriticalAlertItem[];
}) {
  const [offlineAlerts, setOfflineAlerts] = useState<CriticalAlertItem[]>([]);

  useEffect(() => {
    let cancelled = false;

    async function inspectQueue() {
      if (!userId || userId === "guest") {
        if (!cancelled) setOfflineAlerts([]);
        return;
      }
      try {
        const items = await listQueuedMutations();
        const mine = items.filter((item) => item.ownerUserId === userId);
        const authPaused = mine.filter((item) => item.status === "auth_required");
        const txConflicts = mine.filter(
          (item) => item.status === "conflict" && item.entityType === "transaction"
        );
        const otherConflicts = mine.filter(
          (item) => item.status === "conflict" && item.entityType !== "transaction"
        );
        const next: CriticalAlertItem[] = [];
        if (authPaused.length > 0) {
          next.push({
            id: "offline-auth-paused",
            severity: "critical",
            kind: "sync_auth",
            title: "Offline sync paused for authentication",
            detail: `${authPaused.length} queued item(s) require signing in again before syncing.`,
            href: "/login",
          });
        }
        if (txConflicts.length > 0) {
          next.push({
            id: "offline-fin-conflict",
            severity: "critical",
            kind: "sync_conflict",
            title: "Offline financial sync conflict",
            detail: `${txConflicts.length} transaction change(s) halted safely to protect wallet balances.`,
            href: "/finance/transactions",
          });
        } else if (otherConflicts.length > 0) {
          next.push({
            id: "offline-conflict",
            severity: "warning",
            kind: "sync_conflict",
            title: "Offline edit conflict detected",
            detail: `${otherConflicts.length} offline edit(s) need review before syncing.`,
            href: "/notifications",
          });
        }
        if (!cancelled) setOfflineAlerts(next);
      } catch {
        // IndexedDB unavailable
      }
    }

    inspectQueue();
    const onUpdate = () => void inspectQueue();
    window.addEventListener(NYXIE_QUEUE_UPDATED_EVENT, onUpdate);
    window.addEventListener("online", onUpdate);
    return () => {
      cancelled = true;
      window.removeEventListener(NYXIE_QUEUE_UPDATED_EVENT, onUpdate);
      window.removeEventListener("online", onUpdate);
    };
  }, [userId]);

  const combined = [...offlineAlerts, ...serverAlerts];
  if (combined.length === 0) return null;

  return (
    <section
      aria-label="Critical workspace alerts"
      role="region"
      className="space-y-2"
    >
      {combined.map((alert) => {
        const isCritical = alert.severity === "critical";
        return (
          <div
            key={alert.id}
            role={isCritical ? "alert" : "status"}
            aria-live={isCritical ? "assertive" : "polite"}
            className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-[#111111] px-3.5 py-2.5 text-xs text-[#111111] shadow-[2px_2px_0_#111111] ${
              isCritical ? "bg-[#FFB2EF]" : "bg-[#FFDB58]"
            }`}
          >
            <div className="flex items-start gap-2 min-w-0">
              {isCritical ? (
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <div className="min-w-0">
                <p className="font-extrabold">{alert.title}</p>
                <p className="font-medium text-[#111111]/85">{alert.detail}</p>
              </div>
            </div>
            <Link
              href={alert.href}
              className="inline-flex min-h-[34px] shrink-0 items-center rounded-xl border-2 border-[#111111] bg-[#FFFDF7] px-3 font-extrabold text-[#111111] hover:bg-[#F4D738]"
            >
              Review
            </Link>
          </div>
        );
      })}
    </section>
  );
}
