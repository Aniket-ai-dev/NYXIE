"use client";

import { useState } from "react";
import { TimelineCanvas } from "@/components/dashboard/TimelineCanvas";
import { WeeklyTimeGrid } from "@/components/calendar/WeeklyTimeGrid";
import type { TimelineItem } from "@/components/dashboard/types";
import { SegmentedControl } from "@/components/ui/primitives";

export function CalendarClient({
  timezone,
  displayName,
  todayLocal,
  items,
  archivedCount,
  completedCount,
}: {
  timezone: string;
  displayName: string;
  todayLocal: string;
  items: TimelineItem[];
  archivedCount: number;
  completedCount: number;
}) {
  const [mode, setMode] = useState<"timeline" | "week_grid">("timeline");

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <SegmentedControl
          ariaLabel="Calendar layout mode"
          value={mode}
          onChange={setMode}
          options={[
            { value: "timeline", label: "Timeline" },
            { value: "week_grid", label: "Week Grid" },
          ]}
        />
      </div>
      {mode === "week_grid" ? (
        <WeeklyTimeGrid
          timezone={timezone}
          todayLocal={todayLocal}
          items={items}
        />
      ) : (
        <TimelineCanvas
          timezone={timezone}
          displayName={displayName}
          todayLocal={todayLocal}
          initialRange="month"
          items={items}
          archivedCount={archivedCount}
          completedCount={completedCount}
        />
      )}
    </div>
  );
}
