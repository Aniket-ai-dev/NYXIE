import { describe, expect, it } from "vitest";
import { formatAiToolLabel, formatRecurrenceLabel } from "@/lib/format/labels";

describe("Phase 2 human-readable labels (zero raw rrule_text / toolName)", () => {
  it("formats RRULE strings cleanly", () => {
    expect(formatRecurrenceLabel("FREQ=DAILY;INTERVAL=1")).toBe("Every day");
    expect(formatRecurrenceLabel("FREQ=WEEKLY;BYDAY=MO,WE,FR")).toBe(
      "Every week on Mon, Wed, Fri"
    );
    expect(formatRecurrenceLabel("FREQ=MONTHLY;INTERVAL=2")).toBe("Every 2 months");
    expect(formatRecurrenceLabel(null)).toBe("");
  });

  it("formats internal AI tool names cleanly", () => {
    expect(formatAiToolLabel("update_schedule_preferences")).toBe(
      "Update schedule preferences"
    );
    expect(formatAiToolLabel("create_task")).toBe("Create task");
  });
});
