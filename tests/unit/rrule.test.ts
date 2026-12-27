import { describe, expect, it } from "vitest";
import {
  expandRRuleInWindow,
  getNextOccurrenceUtc,
  isValidRRule,
} from "@/modules/routine/rrule";
import { formatUtcInUserTz, localDateTimeToUtcIso } from "@/lib/date";

describe("RFC 5545 RRULE & IANA DST recurrence accuracy", () => {
  it("validates RFC 5545 RRULE syntax", () => {
    expect(isValidRRule("FREQ=DAILY;INTERVAL=1")).toBe(true);
    expect(isValidRRule("FREQ=WEEKLY;BYDAY=MO,WE,FR")).toBe(true);
    expect(isValidRRule("NOT_AN_RRULE")).toBe(false);
  });

  it("keeps 07:30 local wall-clock invariant across US DST spring-forward", () => {
    // America/New_York springs forward on Sunday March 8, 2026 at 02:00
    const anchorUtc = localDateTimeToUtcIso(
      "2026-03-07",
      "07:30",
      "America/New_York"
    );
    const hits = expandRRuleInWindow({
      rruleText: "FREQ=DAILY;INTERVAL=1",
      anchorStartUtc: anchorUtc,
      timezone: "America/New_York",
      windowStartUtc: "2026-03-07T00:00:00.000Z",
      windowEndUtc: "2026-03-10T23:59:59.000Z",
    });

    expect(hits.map((h) => h.localDate)).toEqual([
      "2026-03-07",
      "2026-03-08",
      "2026-03-09",
      "2026-03-10",
    ]);
    // Local wall-clock time MUST stay 07:30 on all days despite UTC offset shifting -5 -> -4!
    expect(hits.every((h) => h.localTime === "07:30")).toBe(true);
    expect(hits[0]?.utcIso).toBe("2026-03-07T12:30:00.000Z"); // EST (UTC-5)
    expect(hits[1]?.utcIso).toBe("2026-03-08T11:30:00.000Z"); // EDT (UTC-4)
  });

  it("expands weekly weekday patterns and computes next occurrence", () => {
    const anchorUtc = localDateTimeToUtcIso("2026-12-07", "08:00", "Asia/Kolkata"); // Monday
    const next = getNextOccurrenceUtc({
      rruleText: "FREQ=WEEKLY;BYDAY=MO,WE,FR",
      anchorStartUtc: anchorUtc,
      timezone: "Asia/Kolkata",
      afterUtc: anchorUtc,
    });
    expect(next).not.toBeNull();
    expect(formatUtcInUserTz(next!, "Asia/Kolkata", "yyyy-MM-dd HH:mm")).toBe(
      "2026-12-09 08:00"
    ); // Wednesday
  });
});
