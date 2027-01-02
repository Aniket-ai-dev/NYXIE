// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  GET as getDailyRoute,
  PATCH as patchDailyRoute,
} from "@/app/api/daily/route";
import { POST as carryOverRoute } from "@/app/api/daily/carry-over/route";
import {
  GET as getWellnessRoute,
  PATCH as patchWellnessRoute,
} from "@/app/api/wellness/route";
import {
  DELETE as deleteEntryRoute,
  PATCH as patchEntryRoute,
} from "@/app/api/nutrition/entries/[id]/route";
import { getDailyLog, getNutritionLog } from "@/modules/daily/service";
import { createMealEntry } from "@/modules/nutrition/service";
import { createTask } from "@/modules/routine/service";
import { getAiPreferences } from "@/modules/ai/service";
import {
  loadHarnessState,
  resetHarnessState,
  saveHarnessState,
} from "@/services/database/harness";

const mockGetAuth = vi.fn();
vi.mock("@/services/auth/session", () => ({
  getAuthenticatedUser: () => mockGetAuth(),
  LOCAL_SESSION_COOKIE: "lifeos_local_session",
}));

describe("Phase 1B daily logs, wellness separation, nutrition [id] & AI consent defaults", () => {
  const userA = {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    email: "a@nyxie.app",
    emailVerified: true,
  };
  const userB = {
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    email: "b@nyxie.app",
    emailVerified: true,
  };

  beforeEach(() => {
    resetHarnessState();
    const state = loadHarnessState();
    const now = new Date().toISOString();
    state.users.push(
      {
        id: userA.id,
        email: userA.email,
        passwordHash: "synthetic",
        passwordSalt: "synthetic",
        emailVerified: true,
        createdAt: now,
      },
      {
        id: userB.id,
        email: userB.email,
        passwordHash: "synthetic",
        passwordSalt: "synthetic",
        emailVerified: true,
        createdAt: now,
      }
    );
    saveHarnessState(state);
    mockGetAuth.mockResolvedValue(null);
  });

  it("routes water_ml strictly to nutrition_logs and lifestyle metrics strictly to daily_logs.wellness", async () => {
    const unauth = await getWellnessRoute(
      new NextRequest("http://localhost:3000/api/wellness?date=2027-01-02")
    );
    expect(unauth.status).toBe(401);

    mockGetAuth.mockResolvedValue(userA);
    const patchRes = await patchWellnessRoute(
      new NextRequest("http://localhost:3000/api/wellness", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          date: "2027-01-02",
          water_delta_ml: 250,
          sleep_minutes: 450,
          exercise_minutes: 40,
          reading_minutes: 25,
          mindfulness_minutes: 10,
        }),
      })
    );
    expect(patchRes.status).toBe(200);
    const body = (await patchRes.json()) as {
      water_ml: number;
      wellness: { sleep_minutes: number; exercise_minutes: number };
    };
    expect(body.water_ml).toBe(250);
    expect(body.wellness.sleep_minutes).toBe(450);

    // Verify storage separation
    const nLog = await getNutritionLog(userA.id, "2027-01-02");
    expect(nLog?.water_ml).toBe(250);
    expect((nLog as unknown as Record<string, unknown>).sleep_minutes).toBeUndefined();
    expect((nLog as unknown as Record<string, unknown>).exercise_minutes).toBeUndefined();

    const dLog = await getDailyLog(userA.id, "2027-01-02");
    expect(dLog?.wellness.sleep_minutes).toBe(450);
    expect(dLog?.wellness.exercise_minutes).toBe(40);
    expect(dLog?.wellness.reading_minutes).toBe(25);
    expect(dLog?.wellness.mindfulness_minutes).toBe(10);
    expect((dLog as unknown as Record<string, unknown>).water_ml).toBeUndefined();

    // Cross-user isolation
    mockGetAuth.mockResolvedValue(userB);
    const bRes = await getWellnessRoute(
      new NextRequest("http://localhost:3000/api/wellness?date=2027-01-02")
    );
    const bJson = (await bRes.json()) as {
      water_ml: number;
      wellness: { sleep_minutes: number | null };
    };
    expect(bJson.water_ml).toBe(0);
    expect(bJson.wellness.sleep_minutes).toBeNull();
  });

  it("manages Daily Top 3, rejects foreign tasks, and supports explicit carry-over", async () => {
    const taskA = await createTask(userA.id, {
      title: "Ship Phase 1B",
      notes: "",
      category: "Work",
      priority: "high",
      status: "todo",
      timezone: "Asia/Kolkata",
    });
    const taskB = await createTask(userB.id, {
      title: "Foreign task",
      notes: "",
      category: "Work",
      priority: "high",
      status: "todo",
      timezone: "Asia/Kolkata",
    });

    mockGetAuth.mockResolvedValue(userA);
    const foreignRes = await patchDailyRoute(
      new NextRequest("http://localhost:3000/api/daily", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          date: "2027-01-02",
          top_3_task_ids: [taskB.id],
        }),
      })
    );
    expect(foreignRes.status).toBe(404);

    const okRes = await patchDailyRoute(
      new NextRequest("http://localhost:3000/api/daily", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          date: "2027-01-02",
          top_3_task_ids: [taskA.id],
        }),
      })
    );
    expect(okRes.status).toBe(200);

    const carryRes = await carryOverRoute(
      new NextRequest("http://localhost:3000/api/daily/carry-over", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          from_date: "2027-01-02",
          to_date: "2027-01-03",
          task_ids: [taskA.id],
        }),
      })
    );
    expect(carryRes.status).toBe(200);
    const getNext = await getDailyRoute(
      new NextRequest("http://localhost:3000/api/daily?date=2027-01-03")
    );
    const nextJson = (await getNext.json()) as {
      daily_log: { top_3_task_ids: string[]; carried_over_from: string | null };
    };
    expect(nextJson.daily_log.top_3_task_ids).toEqual([taskA.id]);
    expect(nextJson.daily_log.carried_over_from).toBe("2027-01-02");
  });

  it("supports nutrition entry PATCH/DELETE and defaults all AI consent scopes to false", async () => {
    const entry = await createMealEntry(userA.id, {
      food_name: "Poha",
      meal_slot: "breakfast",
      servings: 1,
      calories: 250,
      protein_g: 6,
      carbs_g: 42,
      fat_g: 7,
      is_estimated: true,
    });

    mockGetAuth.mockResolvedValue(userA);
    const patchRes = await patchEntryRoute(
      new NextRequest(`http://localhost:3000/api/nutrition/entries/${entry.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ servings: 2 }),
      }),
      { params: Promise.resolve({ id: entry.id }) }
    );
    expect(patchRes.status).toBe(200);

    const delRes = await deleteEntryRoute(
      new NextRequest(`http://localhost:3000/api/nutrition/entries/${entry.id}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: entry.id }) }
    );
    expect(delRes.status).toBe(200);

    const aiPrefs = await getAiPreferences(userA.id);
    expect(aiPrefs.consent_scopes).toEqual({
      nutrition: false,
      wellness: false,
      reflections: false,
      finance: false,
    });
  });
});
