// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  parseParagraphWithLocalEngine,
  splitScheduleClauses,
} from "@/modules/ai/local-parser";

describe("AI deterministic schedule paragraph parser", () => {
  const userId = "11111111-1111-4111-8111-111111111111";

  it("splits schedule clauses cleanly without breaking weekday or grocery lists", () => {
    const clauses = splitScheduleClauses(
      "Gym from 7:30 to 8:30 AM on Mon, Wed, Fri. Buy 5kg basmati rice, 2 litre milk, 1 dozen eggs."
    );
    expect(clauses).toHaveLength(2);
    expect(clauses[0]).toContain("Mon, Wed, Fri");
    expect(clauses[1]).toContain("5kg basmati rice, 2 litre milk, 1 dozen eggs");
  });

  it("parses a rich multi-feature schedule paragraph into validated actions across all domains", async () => {
    const paragraph = [
      "I wake up at 6:30 AM and sleep at 10:30 PM.",
      "Morning routine from 6:45 to 7:15 AM: meditation 15 mins, stretching 15 mins.",
      "Gym from 7:30 to 8:30 AM on Mon, Wed, Fri.",
      "Dentist appointment on Friday at 4pm.",
      "Remind me to pay electricity bill tomorrow at 10am.",
      "Habit: read 20 pages daily.",
      "Goal: save 100000 INR by 2027-06-30.",
      "Set monthly budget 25000 INR.",
      "Recurring bill: rent 15000 on the 1st of every month.",
      "Spent 450 on coffee today.",
      "Buy 5kg basmati rice, 2 litre milk, 1 dozen eggs for weekly groceries.",
      "Breakfast: oats with banana (350 kcal, 15g protein).",
      "Set daily calorie target 2200 kcal and 120g protein.",
    ].join(" ");

    const result = await parseParagraphWithLocalEngine(paragraph, {
      userId,
      timezone: "Asia/Kolkata",
      currency: "INR",
      todayLocal: "2026-12-27",
      tasks: [],
      routines: [],
      habits: [],
      goals: [],
      shoppingLists: [],
    });

    const toolNames = result.pendingActions.map((a) => a.toolName);
    expect(toolNames).toContain("update_schedule_preferences");
    expect(toolNames).toContain("create_routine");
    expect(toolNames).toContain("create_task");
    expect(toolNames).toContain("create_reminder");
    expect(toolNames).toContain("create_habit");
    expect(toolNames).toContain("create_goal");
    expect(toolNames).toContain("create_budget");
    expect(toolNames).toContain("create_recurring_transaction");
    expect(toolNames).toContain("create_transaction");
    expect(toolNames).toContain("create_shopping_list");
    expect(toolNames).toContain("log_meal_entry");
    expect(toolNames).toContain("update_nutrition_goals");

    const prefAction = result.pendingActions.find(
      (a) => a.toolName === "update_schedule_preferences"
    );
    expect(prefAction?.payload).toMatchObject({
      wake_time_local: "06:30",
      sleep_time_local: "22:30",
    });

    const morningRoutine = result.pendingActions.find(
      (a) =>
        a.toolName === "create_routine" &&
        String(a.payload.title).toLowerCase().includes("morning")
    );
    expect(morningRoutine?.payload.start_time_local).toBe("06:45");
    expect(
      (morningRoutine?.payload.steps as Array<{ title: string }>).length
    ).toBe(2);

    const gymRoutine = result.pendingActions.find(
      (a) =>
        a.toolName === "create_routine" &&
        String(a.payload.title).toLowerCase().includes("gym")
    );
    expect(gymRoutine?.payload.rrule_text).toBe("FREQ=WEEKLY;BYDAY=MO,WE,FR");

    const groceryAction = result.pendingActions.find(
      (a) => a.toolName === "create_shopping_list"
    );
    expect(
      (groceryAction?.payload.items as Array<{ item_name: string }>).length
    ).toBe(3);

    const txAction = result.pendingActions.find(
      (a) => a.toolName === "create_transaction"
    );
    expect(txAction?.payload.amount_minor).toBe(45000);
  });

  it("matches existing tasks and habits for natural-language completion commands", async () => {
    const result = await parseParagraphWithLocalEngine(
      "Complete task Submit report. Log habit Morning Walk.",
      {
        userId,
        timezone: "Asia/Kolkata",
        currency: "INR",
        todayLocal: "2026-12-27",
        tasks: [
          {
            id: "11111111-1111-4111-8111-111111111112",
            user_id: userId,
            title: "Submit report",
            notes: "",
            category: "Work",
            priority: "high",
            status: "todo",
            due_at: null,
            start_at: null,
            end_at: null,
            estimated_minutes: 30,
            rrule_text: null,
            timezone: "Asia/Kolkata",
            snoozed_until: null,
            completed_at: null,
            idempotency_key: null,
            created_at: "2026-12-27T00:00:00.000Z",
            updated_at: "2026-12-27T00:00:00.000Z",
          },
        ],
        routines: [],
        habits: [
          {
            id: "11111111-1111-4111-8111-111111111113",
            user_id: userId,
            title: "Morning Walk",
            description: "",
            tracking_type: "boolean",
            target_value: 1,
            unit_label: "check",
            rrule_text: "FREQ=DAILY;INTERVAL=1",
            timezone: "Asia/Kolkata",
            is_archived: false,
            idempotency_key: null,
            created_at: "2026-12-27T00:00:00.000Z",
            updated_at: "2026-12-27T00:00:00.000Z",
          },
        ],
        goals: [],
        shoppingLists: [],
      }
    );

    expect(result.pendingActions).toHaveLength(2);
    expect(result.pendingActions[0]?.toolName).toBe("update_task");
    expect(result.pendingActions[0]?.payload.status).toBe("completed");
    expect(result.pendingActions[1]?.toolName).toBe("log_habit");
    expect(result.pendingActions[1]?.payload.completed).toBe(true);
  });
});
