"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, RotateCcw } from "lucide-react";
import {
  DASHBOARD_WIDGET_META,
  hasCustomDashboardWidgets,
  moveDashboardWidget,
  normalizeDashboardWidgets,
  type DashboardWidgetId,
  type DashboardWidgetPref,
} from "@/lib/dashboard/widgets";
import { apiMutate } from "@/lib/client/api";
import {
  BrutalBottomSheet,
  Button,
  StatusBanner,
} from "@/components/ui/primitives";
import type { EnabledModulesMap } from "@/types/database";

export function CustomizeDashboardModal({
  open,
  onClose,
  widgets,
  enabledModules,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  widgets: DashboardWidgetPref[];
  enabledModules: EnabledModulesMap;
  onSaved: (next: DashboardWidgetPref[]) => void;
}) {
  const [draft, setDraft] = useState<DashboardWidgetPref[]>(() =>
    normalizeDashboardWidgets(widgets)
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);

  // Sync draft when reopened with updated server preferences
  const [lastOpen, setLastOpen] = useState(open);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setDraft(normalizeDashboardWidgets(widgets));
      setError(null);
      setConfirmReset(false);
      setAnnouncement("");
    }
  }

  const isCustomized = hasCustomDashboardWidgets(draft);

  function toggleVisibility(id: DashboardWidgetId) {
    setDraft((prev) =>
      prev.map((w) => {
        if (w.id !== id) return w;
        const nextVisible = !w.visible;
        setAnnouncement(
          `${DASHBOARD_WIDGET_META[id].label} ${nextVisible ? "shown" : "hidden"}.`
        );
        return { ...w, visible: nextVisible };
      })
    );
  }

  function handleMove(id: DashboardWidgetId, direction: "up" | "down") {
    setDraft((prev) => {
      const next = moveDashboardWidget(prev, id, direction);
      const newPos = next.findIndex((w) => w.id === id) + 1;
      setAnnouncement(
        `Moved ${DASHBOARD_WIDGET_META[id].label} to position ${newPos} of ${next.length}.`
      );
      return next;
    });
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const res = await apiMutate<{ dashboard_widgets: DashboardWidgetPref[] }>(
        "/api/preferences/dashboard-widgets",
        {
          method: "PATCH",
          body: { dashboard_widgets: draft },
        }
      );
      if (!res.ok || !res.data?.dashboard_widgets) {
        setError(res.error ?? "Could not save dashboard layout.");
        return;
      }
      onSaved(res.data.dashboard_widgets);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  async function handleResetConfirmed() {
    setSaving(true);
    setError(null);
    try {
      const res = await apiMutate<{ dashboard_widgets: DashboardWidgetPref[] }>(
        "/api/preferences/dashboard-widgets",
        {
          method: "PATCH",
          body: { reset: true },
        }
      );
      if (!res.ok || !res.data?.dashboard_widgets) {
        setError(res.error ?? "Could not reset dashboard layout.");
        return;
      }
      setDraft(res.data.dashboard_widgets);
      setConfirmReset(false);
      setAnnouncement("Dashboard layout reset to defaults.");
      onSaved(res.data.dashboard_widgets);
    } finally {
      setSaving(false);
    }
  }

  return (
    <BrutalBottomSheet
      open={open}
      onClose={onClose}
      title="Customize Dashboard"
    >
      <div className="space-y-4">
        <p className="text-xs text-[var(--text-secondary)]">
          Changes only affect card visibility and order on your Dashboard. Your
          modules, reminders, schedules, Life Balance, and data are never altered.
          Critical alerts always remain visible.
        </p>

        <div className="sr-only" aria-live="polite" role="status">
          {announcement}
        </div>

        {error ? <StatusBanner tone="error" message={error} /> : null}

        <ul className="space-y-2">
          {draft.map((item, idx) => {
            const meta = DASHBOARD_WIDGET_META[item.id];
            const moduleDisabled =
              meta.moduleKey && enabledModules[meta.moduleKey] === false;
            return (
              <li
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-2xl border-2 border-[var(--border-ink)] bg-[var(--surface-elevated)] px-3 py-2.5"
              >
                <label className="flex items-start gap-2.5 min-w-0 flex-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={item.visible}
                    onChange={() => toggleVisibility(item.id)}
                    aria-label={`Show ${meta.label} widget`}
                    className="mt-1 h-4 w-4 shrink-0 accent-[#111111]"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-extrabold text-[var(--text-primary)] truncate">
                      {meta.label}
                      {moduleDisabled ? (
                        <span className="ml-2 text-[11px] font-semibold text-[var(--text-muted)]">
                          (Module disabled)
                        </span>
                      ) : null}
                    </span>
                    <span className="block text-[11px] text-[var(--text-secondary)]">
                      {meta.description}
                    </span>
                  </span>
                </label>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0 || saving}
                    aria-label={`Move ${meta.label} up`}
                    onClick={() => handleMove(item.id, "up")}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border-2 border-[var(--border-ink)] bg-[var(--surface-card)] text-[var(--text-primary)] disabled:opacity-35 hover:bg-[#F4D738] hover:text-[#111111] cursor-pointer"
                  >
                    <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === draft.length - 1 || saving}
                    aria-label={`Move ${meta.label} down`}
                    onClick={() => handleMove(item.id, "down")}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border-2 border-[var(--border-ink)] bg-[var(--surface-card)] text-[var(--text-primary)] disabled:opacity-35 hover:bg-[#F4D738] hover:text-[#111111] cursor-pointer"
                  >
                    <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-[var(--border-subtle)] pt-3">
          {!confirmReset ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={saving}
              onClick={() => {
                if (isCustomized) {
                  setConfirmReset(true);
                } else {
                  setAnnouncement("Dashboard is already using default layout.");
                }
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset to Defaults
            </Button>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <Button
                type="button"
                variant="danger"
                size="sm"
                disabled={saving}
                onClick={handleResetConfirmed}
              >
                Confirm Reset
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={saving}
                onClick={() => setConfirmReset(false)}
              >
                Cancel
              </Button>
            </span>
          )}

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={saving}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={saving}
              onClick={handleSave}
            >
              {saving ? "Saving..." : "Save Layout"}
            </Button>
          </div>
        </div>
      </div>
    </BrutalBottomSheet>
  );
}
