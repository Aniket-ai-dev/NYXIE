const DAY_MAP: Record<string, string> = {
  MO: "Mon",
  TU: "Tue",
  WE: "Wed",
  TH: "Thu",
  FR: "Fri",
  SA: "Sat",
  SU: "Sun",
};

/**
 * Formats an RFC 5545 RRULE string into calm, human-readable copy so raw
 * internal recurrence syntax (`FREQ=DAILY;INTERVAL=1`) is never exposed in UI.
 */
export function formatRecurrenceLabel(rrule: string | null | undefined): string {
  if (!rrule) return "";
  const cleaned = rrule.trim().toUpperCase().replace(/^RRULE:/, "");
  const parts = Object.fromEntries(
    cleaned
      .split(";")
      .map((kv) => kv.split("="))
      .filter((pair): pair is [string, string] => pair.length === 2)
  );
  const freq = parts.FREQ;
  const interval = Math.max(1, Number(parts.INTERVAL) || 1);
  const byDay = parts.BYDAY
    ? parts.BYDAY.split(",")
        .map((d) => DAY_MAP[d.trim()] ?? d.trim())
        .join(", ")
    : null;

  if (freq === "DAILY") {
    return interval === 1 ? "Every day" : `Every ${interval} days`;
  }
  if (freq === "WEEKLY") {
    const prefix = interval === 1 ? "Every week" : `Every ${interval} weeks`;
    return byDay ? `${prefix} on ${byDay}` : prefix;
  }
  if (freq === "MONTHLY") {
    return interval === 1 ? "Every month" : `Every ${interval} months`;
  }
  if (freq === "YEARLY") {
    return interval === 1 ? "Every year" : `Every ${interval} years`;
  }
  return "Repeating schedule";
}

/**
 * Converts internal AI tool identifiers (e.g. `update_schedule_preferences`)
 * into friendly action labels for user-facing cards.
 */
export function formatAiToolLabel(toolName: string): string {
  const clean = toolName
    .trim()
    .replace(/_/g, " ")
    .replace(/\s+/g, " ");
  if (!clean) return "Workspace action";
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}
