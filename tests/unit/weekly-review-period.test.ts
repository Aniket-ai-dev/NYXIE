import { describe, expect, it } from "vitest";
import {
  computeIsoWeekPeriod,
  listRecentIsoWeekPeriods,
  parseWeeklyReviewId,
} from "@/lib/reviews/period";

describe("Phase 1C immutable ISO weekly review periods", () => {
  it("computes Monday–Sunday ISO weeks regardless of weekday or DST shifts", () => {
    // 2027-01-02 is Saturday -> Mon 2026-12-28 to Sun 2027-01-03 (ISO 2026-W53)
    const sat = computeIsoWeekPeriod("2027-01-02", "Asia/Kolkata");
    expect(sat.periodStartLocal).toBe("2026-12-28");
    expect(sat.periodEndLocal).toBe("2027-01-03");
    expect(sat.reviewId).toBe("weekly_2026-W53");

    // Sunday 2027-01-03 stays in the exact same ISO week
    const sun = computeIsoWeekPeriod("2027-01-03", "Asia/Kolkata");
    expect(sun.reviewId).toBe(sat.reviewId);
    expect(sun.periodStartLocal).toBe("2026-12-28");
    expect(sun.periodEndLocal).toBe("2027-01-03");

    // Monday 2027-01-04 begins 2027-W01
    const mon = computeIsoWeekPeriod("2027-01-04", "Asia/Kolkata");
    expect(mon.reviewId).toBe("weekly_2027-W01");
    expect(mon.periodStartLocal).toBe("2027-01-04");
    expect(mon.periodEndLocal).toBe("2027-01-10");

    // America/New_York spring-forward DST week (2027-03-14 Sunday)
    const dstSpring = computeIsoWeekPeriod("2027-03-14", "America/New_York");
    expect(dstSpring.periodStartLocal).toBe("2027-03-08");
    expect(dstSpring.periodEndLocal).toBe("2027-03-14");
    expect(dstSpring.reviewId).toBe("weekly_2027-W10");

    // Round-trip deterministic parse
    expect(parseWeeklyReviewId("weekly_2027-W10", "America/New_York")).toEqual(
      dstSpring
    );
    expect(parseWeeklyReviewId("weekly_2027-W99", "UTC")).toBeNull();
  });

  it("lists distinct recent ISO weeks for retroactive completion", () => {
    const recent = listRecentIsoWeekPeriods("2027-01-02", "Asia/Kolkata", 6);
    expect(recent).toHaveLength(6);
    expect(new Set(recent.map((p) => p.reviewId)).size).toBe(6);
  });
});
