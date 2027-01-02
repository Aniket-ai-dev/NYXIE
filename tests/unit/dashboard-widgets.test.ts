import { describe, expect, it } from "vitest";
import {
  CANONICAL_DASHBOARD_WIDGET_IDS,
  DEFAULT_DASHBOARD_WIDGETS,
  getVisibleOrderedWidgets,
  hasCustomDashboardWidgets,
  moveDashboardWidget,
  normalizeDashboardWidgets,
} from "@/lib/dashboard/widgets";
import type { EnabledModulesMap } from "@/types/database";

const ALL_ON: EnabledModulesMap = {
  finance: true,
  ration: true,
  routine: true,
  habits: true,
  goals: true,
  nutrition: true,
  ai: true,
};

describe("Dashboard widget personalization invariants (Phase 1A)", () => {
  it("uses canonical default order: top3, schedule, habits, wellness, checkout, secondary", () => {
    expect(CANONICAL_DASHBOARD_WIDGET_IDS).toEqual([
      "top3",
      "schedule",
      "habits",
      "wellness",
      "checkout",
      "secondary",
    ]);
    expect(normalizeDashboardWidgets(undefined)).toEqual(
      DEFAULT_DASHBOARD_WIDGETS
    );
    expect(hasCustomDashboardWidgets(DEFAULT_DASHBOARD_WIDGETS)).toBe(false);
  });

  it("ignores unknown widget IDs, deduplicates, and appends missing canonical IDs with defaults", () => {
    const normalized = normalizeDashboardWidgets([
      { id: "unknown_future_card", visible: false, order: 0 },
      { id: "habits", visible: false, order: 1 },
      { id: "habits", visible: true, order: 2 },
      { id: "top3", visible: true, order: 5 },
    ]);
    expect(normalized.map((w) => w.id)).toEqual([
      "habits",
      "top3",
      "schedule",
      "wellness",
      "checkout",
      "secondary",
    ]);
    expect(normalized.find((w) => w.id === "habits")?.visible).toBe(false);
    expect(normalized.find((w) => w.id === "schedule")?.visible).toBe(true);
    expect(normalized.every((w, i) => w.order === i)).toBe(true);
    expect(hasCustomDashboardWidgets(normalized)).toBe(true);
  });

  it("reorders widgets cleanly via Move Up / Move Down without losing entries", () => {
    const moved = moveDashboardWidget(DEFAULT_DASHBOARD_WIDGETS, "habits", "up");
    expect(moved.map((w) => w.id)).toEqual([
      "top3",
      "habits",
      "schedule",
      "wellness",
      "checkout",
      "secondary",
    ]);
    const topStays = moveDashboardWidget(moved, "top3", "up");
    expect(topStays.map((w) => w.id)).toEqual(moved.map((w) => w.id));
  });

  it("hides widgets for disabled modules without mutating stored preferences", () => {
    const prefs = normalizeDashboardWidgets(DEFAULT_DASHBOARD_WIDGETS);
    const visible = getVisibleOrderedWidgets(prefs, {
      ...ALL_ON,
      habits: false,
      nutrition: false,
    });
    expect(visible.map((w) => w.id)).toEqual([
      "top3",
      "schedule",
      "checkout",
      "secondary",
    ]);
    // Stored prefs remain completely untouched
    expect(prefs.find((w) => w.id === "habits")?.visible).toBe(true);
    expect(prefs.find((w) => w.id === "wellness")?.visible).toBe(true);
  });
});
