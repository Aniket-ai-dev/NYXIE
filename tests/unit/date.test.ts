import { describe, expect, it } from "vitest";
import {
  formatUtcInUserTz,
  getLocalDateKey,
  isValidIanaTimezone,
  localDateTimeToUtcIso,
  resolveTimezone,
} from "@/lib/date";
import {
  formatUtcOffsetLabel,
  getAllIanaTimezones,
  getTimezoneOptions,
  getUtcOffsetMinutes,
} from "@/lib/timezones";

describe("UTC and IANA timezone date conversion", () => {
  it("converts Asia/Kolkata local datetime to exact UTC ISO", () => {
    const utcIso = localDateTimeToUtcIso("2026-06-15", "09:30", "Asia/Kolkata");
    expect(utcIso).toBe("2026-06-15T04:00:00.000Z");
    expect(formatUtcInUserTz(utcIso, "Asia/Kolkata", "yyyy-MM-dd HH:mm")).toBe(
      "2026-06-15 09:30"
    );
  });

  it("preserves DST transitions for America/New_York", () => {
    // Winter (EST = UTC-5) vs Summer (EDT = UTC-4)
    const winterUtc = localDateTimeToUtcIso("2026-01-15", "09:00", "America/New_York");
    const summerUtc = localDateTimeToUtcIso("2026-07-15", "09:00", "America/New_York");
    expect(winterUtc).toBe("2026-01-15T14:00:00.000Z");
    expect(summerUtc).toBe("2026-07-15T13:00:00.000Z");
    expect(getLocalDateKey("2026-07-15T03:30:00.000Z", "America/New_York")).toBe(
      "2026-07-14"
    );
  });

  it("validates and falls back safely on blank or invalid timezones", () => {
    expect(isValidIanaTimezone("")).toBe(false);
    expect(isValidIanaTimezone("   ")).toBe(false);
    expect(isValidIanaTimezone("Mars/Olympus")).toBe(false);
    expect(isValidIanaTimezone(" Asia/Kolkata ")).toBe(true);
    expect(resolveTimezone("Mars/Olympus")).toBe("Asia/Kolkata");
  });

  it("provides all IANA timezone options including canonical aliases and UTC offsets", () => {
    const allZones = getAllIanaTimezones({ includeRuntimeZones: true });
    expect(allZones.length).toBeGreaterThanOrEqual(400);

    for (const requiredZone of [
      "UTC",
      "Etc/UTC",
      "Asia/Kolkata",
      "Asia/Kathmandu",
      "Asia/Yangon",
      "Asia/Ho_Chi_Minh",
      "Europe/Kyiv",
      "America/Argentina/Buenos_Aires",
      "America/New_York",
      "Europe/London",
      "Asia/Tokyo",
      "Pacific/Auckland",
    ]) {
      expect(allZones).toContain(requiredZone);
    }

    for (const zone of allZones) {
      expect(isValidIanaTimezone(zone)).toBe(true);
    }

    const winterRef = new Date("2026-01-15T12:00:00.000Z");
    const summerRef = new Date("2026-07-15T12:00:00.000Z");
    expect(formatUtcOffsetLabel(getUtcOffsetMinutes("UTC", winterRef))).toBe(
      "UTC+00:00"
    );
    expect(
      formatUtcOffsetLabel(getUtcOffsetMinutes("Asia/Kolkata", winterRef))
    ).toBe("UTC+05:30");
    expect(
      formatUtcOffsetLabel(getUtcOffsetMinutes("Asia/Kathmandu", winterRef))
    ).toBe("UTC+05:45");
    expect(
      formatUtcOffsetLabel(getUtcOffsetMinutes("America/New_York", winterRef))
    ).toBe("UTC-05:00");
    expect(
      formatUtcOffsetLabel(getUtcOffsetMinutes("America/New_York", summerRef))
    ).toBe("UTC-04:00");

    const options = getTimezoneOptions({
      referenceDate: winterRef,
      includeRuntimeZones: true,
    });
    expect(options.length).toBe(allZones.length);
    const kolkata = options.find((o) => o.value === "Asia/Kolkata");
    expect(kolkata?.label).toBe("(UTC+05:30) Asia/Kolkata");
    expect(kolkata?.searchText).toContain("india");
  });
});
