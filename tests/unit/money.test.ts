import { describe, expect, it } from "vitest";
import {
  addMinor,
  formatMinorCurrency,
  minorToDecimalInput,
  parseMajorToMinor,
  subtractMinor,
  sumMinor,
} from "@/lib/money";

describe("money integer minor-unit arithmetic", () => {
  it("computes ₹5,000 - ₹450 = ₹4,550 in exact paise without float drift", () => {
    const budget = parseMajorToMinor("5000", "INR");
    const expense = parseMajorToMinor("450", "INR");
    expect(budget).toBe(500000);
    expect(expense).toBe(45000);

    const remaining = subtractMinor(budget, expense);
    expect(remaining).toBe(455000);
    expect(formatMinorCurrency(remaining, "INR", { omitZeroDecimals: true })).toBe(
      "₹4,550"
    );
    expect(formatMinorCurrency(remaining, "INR")).toBe("₹4,550.00");
  });

  it("parses fractional strings like 19.99 without IEEE-754 float errors", () => {
    expect(parseMajorToMinor("19.99", "USD")).toBe(1999);
    expect(parseMajorToMinor("450.5", "INR")).toBe(45050);
    expect(parseMajorToMinor("1,25,000.05", "INR")).toBe(12500005);
  });

  it("rejects excessive decimal precision and non-numeric values", () => {
    expect(() => parseMajorToMinor("12.345", "INR")).toThrow();
    expect(() => parseMajorToMinor("abc", "INR")).toThrow();
  });

  it("adds and sums integer minor units accurately", () => {
    expect(addMinor(15050, 4950)).toBe(20000);
    expect(sumMinor([10000, 25050, 14950])).toBe(50000);
    expect(minorToDecimalInput(455000, "INR")).toBe("4550");
    expect(minorToDecimalInput(45050, "INR")).toBe("450.50");
  });
});
