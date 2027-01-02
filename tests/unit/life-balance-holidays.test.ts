// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { findLongWeekends, getIndianHolidaysForYear } from "@/lib/holidays/india";
import { computeLifeBalance } from "@/lib/life/balance";
import {
  createFutureLetter,
  listFutureLettersSafe,
} from "@/modules/life/service";
import { resetHarnessState } from "@/services/database/harness";

describe("Phase 4 Life Balance honesty, offline Indian holidays & Future-Self Letter hard lock", () => {
  beforeEach(() => {
    resetHarnessState();
    process.env.ENCRYPTION_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  });

  it("reports 'No data' and null score whenever modules lack persisted records", () => {
    const dims = computeLifeBalance({
      todayLocal: "2027-01-02",
      currency: "INR",
      tasks: [],
      habits: [],
      logsByHabit: {},
      goals: [],
      budgets: [],
      transactions: [],
      dailyLogs: [],
      reviews: [],
    });
    expect(dims).toHaveLength(5);
    for (const d of dims) {
      expect(d.score).toBeNull();
      expect(d.status).toBe("no_data");
      expect(d.evidence).toBe("No data");
    }
  });

  it("returns offline national + optional state Indian holidays and detects long weekends", () => {
    const national2027 = getIndianHolidaysForYear(2027, "ALL");
    expect(national2027.some((h) => h.name === "Republic Day")).toBe(true);
    expect(national2027.some((h) => h.scope === "MH")).toBe(false);

    const mh2027 = getIndianHolidaysForYear(2027, "MH");
    expect(mh2027.some((h) => h.name === "Maharashtra Day")).toBe(true);

    const longWeekends = findLongWeekends(national2027);
    expect(longWeekends.length).toBeGreaterThan(0);
  });

  it("encrypts Future-Self Letters server-side and hides body until reveal_date_local", async () => {
    await createFutureLetter("u1", {
      title: "Year ahead",
      reveal_date_local: "2028-01-01",
      body: "SUPER_SECRET_FUTURE_MESSAGE",
    });

    const before = await listFutureLettersSafe("u1", "2027-01-02");
    expect(before[0]?.unlocked).toBe(false);
    expect(before[0]?.body).toBeNull();
    expect(JSON.stringify(before)).not.toContain("SUPER_SECRET_FUTURE_MESSAGE");

    const after = await listFutureLettersSafe("u1", "2028-01-01");
    expect(after[0]?.unlocked).toBe(true);
    expect(after[0]?.body).toBe("SUPER_SECRET_FUTURE_MESSAGE");
  });
});
