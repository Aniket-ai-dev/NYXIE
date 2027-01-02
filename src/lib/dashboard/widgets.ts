import type { ModuleKey } from "@/lib/config";
import type { EnabledModulesMap } from "@/types/database";

export const CANONICAL_DASHBOARD_WIDGET_IDS = [
  "top3",
  "schedule",
  "habits",
  "wellness",
  "checkout",
  "secondary",
] as const;

export type DashboardWidgetId = (typeof CANONICAL_DASHBOARD_WIDGET_IDS)[number];

export interface DashboardWidgetPref {
  id: DashboardWidgetId;
  visible: boolean;
  order: number;
}

export interface DashboardWidgetMeta {
  id: DashboardWidgetId;
  label: string;
  description: string;
  moduleKey?: ModuleKey;
}

export const DASHBOARD_WIDGET_META: Readonly<
  Record<DashboardWidgetId, DashboardWidgetMeta>
> = {
  top3: {
    id: "top3",
    label: "Daily Top 3",
    description: "Your three primary focus priorities for today.",
    moduleKey: "routine",
  },
  schedule: {
    id: "schedule",
    label: "Today's Schedule",
    description: "Chronological agenda of tasks, routines, reminders, and bills.",
  },
  habits: {
    id: "habits",
    label: "Habits Today",
    description: "Quick daily habit check-offs and active streaks.",
    moduleKey: "habits",
  },
  wellness: {
    id: "wellness",
    label: "Wellness & Nutrition",
    description: "Daily hydration, macros, and quick wellness summary.",
    moduleKey: "nutrition",
  },
  checkout: {
    id: "checkout",
    label: "Daily Check-Out",
    description: "Evening wrap-up and reflection prompt.",
  },
  secondary: {
    id: "secondary",
    label: "Secondary Insights",
    description: "Finance pulse, goal progress, life overview, and analytics.",
  },
};

export const DEFAULT_DASHBOARD_WIDGETS: readonly DashboardWidgetPref[] =
  CANONICAL_DASHBOARD_WIDGET_IDS.map((id, order) => ({
    id,
    visible: true,
    order,
  }));

const VALID_ID_SET = new Set<string>(CANONICAL_DASHBOARD_WIDGET_IDS);

/**
 * Normalizes persisted widget preferences:
 * - Ignores unknown widget IDs.
 * - Deduplicates repeated IDs (keeping the first valid entry).
 * - Appends any missing canonical widget IDs with default visibility=true.
 * - Re-indexes order contiguously (0..N-1).
 */
export function normalizeDashboardWidgets(
  raw?: readonly unknown[] | null
): DashboardWidgetPref[] {
  const seen = new Set<DashboardWidgetId>();
  const accepted: DashboardWidgetPref[] = [];

  if (Array.isArray(raw)) {
    const sortable: Array<{ id: DashboardWidgetId; visible: boolean; order: number; idx: number }> = [];
    raw.forEach((entry, idx) => {
      if (!entry || typeof entry !== "object") return;
      const candidate = entry as { id?: unknown; visible?: unknown; order?: unknown };
      if (typeof candidate.id !== "string" || !VALID_ID_SET.has(candidate.id)) {
        return;
      }
      const id = candidate.id as DashboardWidgetId;
      if (seen.has(id)) return;
      seen.add(id);
      sortable.push({
        id,
        visible: typeof candidate.visible === "boolean" ? candidate.visible : true,
        order:
          typeof candidate.order === "number" && Number.isFinite(candidate.order)
            ? candidate.order
            : idx,
        idx,
      });
    });

    sortable.sort((a, b) => (a.order !== b.order ? a.order - b.order : a.idx - b.idx));
    for (const item of sortable) {
      accepted.push({ id: item.id, visible: item.visible, order: accepted.length });
    }
  }

  for (const canonicalId of CANONICAL_DASHBOARD_WIDGET_IDS) {
    if (!seen.has(canonicalId)) {
      accepted.push({
        id: canonicalId,
        visible: true,
        order: accepted.length,
      });
    }
  }

  return accepted;
}

/**
 * Returns only widgets that are both user-visible and backed by an enabled module.
 * Never mutates stored preferences, enabled_modules, reminders, or underlying data.
 */
export function getVisibleOrderedWidgets(
  raw: readonly unknown[] | null | undefined,
  enabledModules: EnabledModulesMap
): DashboardWidgetPref[] {
  return normalizeDashboardWidgets(raw).filter((pref) => {
    if (!pref.visible) return false;
    const mod = DASHBOARD_WIDGET_META[pref.id].moduleKey;
    if (!mod) return true;
    return enabledModules[mod] !== false;
  });
}

export function hasCustomDashboardWidgets(
  raw: readonly unknown[] | null | undefined
): boolean {
  const normalized = normalizeDashboardWidgets(raw);
  return normalized.some(
    (item, idx) =>
      item.id !== CANONICAL_DASHBOARD_WIDGET_IDS[idx] || !item.visible
  );
}

export function moveDashboardWidget(
  widgets: readonly DashboardWidgetPref[],
  id: DashboardWidgetId,
  direction: "up" | "down"
): DashboardWidgetPref[] {
  const list = normalizeDashboardWidgets(widgets);
  const idx = list.findIndex((w) => w.id === id);
  if (idx === -1) return list;
  const targetIdx = direction === "up" ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= list.length) return list;
  const next = [...list];
  const current = next[idx]!;
  const swap = next[targetIdx]!;
  next[idx] = { ...swap, order: idx };
  next[targetIdx] = { ...current, order: targetIdx };
  return next;
}

export interface CriticalAlertItem {
  id: string;
  severity: "critical" | "warning";
  kind:
    | "budget_breach"
    | "overdue_payment"
    | "sync_auth"
    | "sync_conflict"
    | "security"
    | "notification";
  title: string;
  detail: string;
  href: string;
}
