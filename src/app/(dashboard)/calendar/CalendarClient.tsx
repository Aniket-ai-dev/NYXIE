"use client";

import { TimelineCanvas } from "@/components/dashboard/TimelineCanvas";
import type { TimelineItem } from "@/components/dashboard/types";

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
  return (
    <TimelineCanvas
      timezone={timezone}
      displayName={displayName}
      todayLocal={todayLocal}
      initialRange="month"
      items={items}
      archivedCount={archivedCount}
      completedCount={completedCount}
    />
  );
}
