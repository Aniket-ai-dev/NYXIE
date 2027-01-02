import { describe, expect, it } from "vitest";
import {
  fuzzyScore,
  searchCommandItems,
  type CommandPaletteSearchItem,
} from "@/lib/command-palette/search";

describe("Command Palette pure-TS fuzzy search (Phase 1A)", () => {
  const sample: CommandPaletteSearchItem[] = [
    {
      id: "task:1",
      entityType: "task",
      title: "Submit quarterly tax receipts",
      subtitle: "Bills · urgent",
      href: "/tasks",
      badge: "Task",
    },
    {
      id: "habit:1",
      entityType: "habit",
      title: "Morning Mobility Stretch",
      subtitle: "15 mins",
      href: "/habits",
      badge: "Habit",
    },
    {
      id: "budget:1",
      entityType: "budget",
      title: "Household Monthly Budget",
      subtitle: "INR · monthly",
      href: "/finance/budgets",
      badge: "Budget",
    },
  ];

  it("ranks exact/prefix/word matches ahead of loose subsequences", () => {
    expect(fuzzyScore("tax", "Submit quarterly tax receipts")!).toBeGreaterThan(
      fuzzyScore("txr", "Submit quarterly tax receipts")!
    );
    const results = searchCommandItems(sample, "mob");
    expect(results[0]?.id).toBe("habit:1");
  });

  it("supports subsequence matching and returns empty array for non-matches", () => {
    expect(searchCommandItems(sample, "sqtr").map((x) => x.id)).toContain(
      "task:1"
    );
    expect(searchCommandItems(sample, "zzzzqqq")).toHaveLength(0);
  });
});
