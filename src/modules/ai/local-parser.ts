import { addDays, format, parseISO } from "date-fns";
import { localDateTimeToUtcIso } from "@/lib/date";
import { parseMajorToMinor } from "@/lib/money";
import type { GoalCategory } from "@/modules/goals/types";
import type { HabitRow } from "@/modules/habits/types";
import type { MealSlot } from "@/modules/nutrition/types";
import type { RationUnit, ShoppingListRow } from "@/modules/ration/types";
import { isValidRRule } from "@/modules/routine/rrule";
import type {
  ReminderCategory,
  RoutineRow,
  TaskPriority,
  TaskRow,
} from "@/modules/routine/types";
import { executeValidatedAiTool } from "./tools";
import type { PendingConfirmationAction } from "./types";

export interface LocalParserContext {
  userId: string;
  timezone: string;
  currency: string;
  todayLocal: string;
  tasks: TaskRow[];
  routines: RoutineRow[];
  habits: HabitRow[];
  goals: Array<{ id: string; title: string; unit_label: string }>;
  shoppingLists: ShoppingListRow[];
}

export interface LocalParseResult {
  pendingActions: PendingConfirmationAction[];
  usedToolNames: string[];
  unmatchedClauses: string[];
  summaryText: string;
}

const WEEKDAY_MAP: Record<string, { rrule: string; jsDay: number }> = {
  sun: { rrule: "SU", jsDay: 0 },
  sunday: { rrule: "SU", jsDay: 0 },
  sundays: { rrule: "SU", jsDay: 0 },
  mon: { rrule: "MO", jsDay: 1 },
  monday: { rrule: "MO", jsDay: 1 },
  mondays: { rrule: "MO", jsDay: 1 },
  tue: { rrule: "TU", jsDay: 2 },
  tues: { rrule: "TU", jsDay: 2 },
  tuesday: { rrule: "TU", jsDay: 2 },
  tuesdays: { rrule: "TU", jsDay: 2 },
  wed: { rrule: "WE", jsDay: 3 },
  wednesday: { rrule: "WE", jsDay: 3 },
  wednesdays: { rrule: "WE", jsDay: 3 },
  thu: { rrule: "TH", jsDay: 4 },
  thur: { rrule: "TH", jsDay: 4 },
  thurs: { rrule: "TH", jsDay: 4 },
  thursday: { rrule: "TH", jsDay: 4 },
  thursdays: { rrule: "TH", jsDay: 4 },
  fri: { rrule: "FR", jsDay: 5 },
  friday: { rrule: "FR", jsDay: 5 },
  fridays: { rrule: "FR", jsDay: 5 },
  sat: { rrule: "SA", jsDay: 6 },
  saturday: { rrule: "SA", jsDay: 6 },
  saturdays: { rrule: "SA", jsDay: 6 },
};

const RATION_UNIT_ALIASES: Record<string, RationUnit> = {
  kg: "kg",
  kgs: "kg",
  kilogram: "kg",
  kilograms: "kg",
  kilo: "kg",
  g: "g",
  gm: "g",
  gms: "g",
  gram: "g",
  grams: "g",
  l: "litre",
  lt: "litre",
  litre: "litre",
  litres: "litre",
  liter: "litre",
  liters: "litre",
  ml: "ml",
  packet: "packet",
  packets: "packet",
  pkt: "packet",
  pack: "packet",
  packs: "packet",
  piece: "piece",
  pieces: "piece",
  pc: "piece",
  pcs: "piece",
  dozen: "dozen",
  dozens: "dozen",
  dz: "dozen",
};

function to24Hour(
  hourRaw: number,
  minuteRaw: number,
  meridiem?: string
): string | null {
  let hour = hourRaw;
  if (minuteRaw < 0 || minuteRaw > 59) return null;
  if (meridiem) {
    const m = meridiem.toLowerCase();
    if (hour < 1 || hour > 12) return null;
    if (m === "am") {
      if (hour === 12) hour = 0;
    } else if (m === "pm") {
      if (hour !== 12) hour += 12;
    }
  } else if (hour < 0 || hour > 23) {
    return null;
  }
  return `${String(hour).padStart(2, "0")}:${String(minuteRaw).padStart(2, "0")}`;
}

function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

function extractTimeRangeAndDuration(clause: string): {
  startTime: string | null;
  endTime: string | null;
  durationMinutes: number | null;
  cleaned: string;
} {
  let cleaned = clause;

  // 1. Explicit range: "from 9:30 to 1:00 PM" / "7:30 - 8:30 am" / "9am to 11am"
  const rangeRegex =
    /\b(?:from\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:-|to|until|till|–)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i;
  const rangeMatch = cleaned.match(rangeRegex);
  let startTime: string | null = null;
  let endTime: string | null = null;

  if (rangeMatch) {
    const h1 = Number(rangeMatch[1]);
    const m1 = Number(rangeMatch[2] ?? "0");
    const mer1 = rangeMatch[3];
    const h2 = Number(rangeMatch[4]);
    const m2 = Number(rangeMatch[5] ?? "0");
    const mer2 = rangeMatch[6];

    let inferredMer1 = mer1;
    let inferredMer2 = mer2;
    if (!mer1 && mer2) {
      // e.g. "9:30 to 1:00 PM" -> 9:30 AM to 1:00 PM; "7:30 to 8:30 AM" -> 7:30 AM to 8:30 AM
      if (mer2.toLowerCase() === "pm" && h1 > h2 && h1 < 12) {
        inferredMer1 = "am";
      } else {
        inferredMer1 = mer2;
      }
    } else if (mer1 && !mer2 && h2 <= 12) {
      inferredMer2 = mer1;
    }

    startTime = to24Hour(h1, m1, inferredMer1);
    endTime = to24Hour(h2, m2, inferredMer2);
    if (startTime && endTime) {
      cleaned = cleaned.replace(rangeMatch[0], " ");
    } else {
      startTime = null;
      endTime = null;
    }
  }

  // 2. Single time: "at 6:30 AM", "at 4pm", "18:00", "7am"
  if (!startTime) {
    const singleRegex =
      /\b(?:at\s+|around\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b|\b(?:at\s+)([01]?\d|2[0-3]):([0-5]\d)\b/i;
    const singleMatch = cleaned.match(singleRegex);
    if (singleMatch) {
      if (singleMatch[1]) {
        startTime = to24Hour(
          Number(singleMatch[1]),
          Number(singleMatch[2] ?? "0"),
          singleMatch[3]
        );
      } else if (singleMatch[4]) {
        startTime = to24Hour(
          Number(singleMatch[4]),
          Number(singleMatch[5] ?? "0")
        );
      }
      if (startTime) {
        cleaned = cleaned.replace(singleMatch[0], " ");
      }
    }
  }

  // 3. Duration: "for 15 mins", "20 minutes", "1.5 hours", "1 hr"
  let durationMinutes: number | null = null;
  const durRegex =
    /\b(?:for\s+)?(\d+(?:\.\d+)?)\s*(hours?|hrs?|hr|minutes?|mins?|min)\b/i;
  const durMatch = cleaned.match(durRegex);
  if (durMatch) {
    const val = Number(durMatch[1]);
    const unit = durMatch[2]!.toLowerCase();
    if (Number.isFinite(val) && val > 0) {
      durationMinutes = unit.startsWith("h")
        ? Math.round(val * 60)
        : Math.round(val);
      cleaned = cleaned.replace(durMatch[0], " ");
    }
  } else if (startTime && endTime) {
    const diff = hhmmToMinutes(endTime) - hhmmToMinutes(startTime);
    if (diff > 0) durationMinutes = diff;
  }

  return {
    startTime,
    endTime,
    durationMinutes,
    cleaned: cleaned.replace(/\s+/g, " ").trim(),
  };
}

function nextLocalDateForJsWeekday(todayLocal: string, targetDay: number): string {
  const base = parseISO(todayLocal);
  const currentDay = base.getUTCDay();
  let delta = (targetDay - currentDay + 7) % 7;
  if (delta === 0) delta = 7;
  return format(addDays(base, delta), "yyyy-MM-dd");
}

function extractDateAndRRule(
  clause: string,
  todayLocal: string
): {
  rruleText: string | null;
  targetDate: string | null;
  cleaned: string;
} {
  let cleaned = clause;
  let rruleText: string | null = null;
  let targetDate: string | null = null;

  // Explicit YYYY-MM-DD
  const isoDateMatch = cleaned.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoDateMatch) {
    targetDate = isoDateMatch[1]!;
    cleaned = cleaned.replace(isoDateMatch[0], " ");
  }

  // Monthly: "1st of every month" / "monthly"
  const domMatch = cleaned.match(
    /\b(?:on\s+(?:the\s+)?)?(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?every\s+month\b/i
  );
  if (domMatch) {
    const dayNum = Math.max(1, Math.min(28, Number(domMatch[1])));
    rruleText = `FREQ=MONTHLY;BYMONTHDAY=${dayNum}`;
    cleaned = cleaned.replace(domMatch[0], " ");
  } else if (/\b(?:every\s+month|monthly)\b/i.test(cleaned)) {
    rruleText = "FREQ=MONTHLY;INTERVAL=1";
    cleaned = cleaned.replace(/\b(?:every\s+month|monthly)\b/gi, " ");
  } else if (/\b(?:weekdays|every\s+weekday|mon\s*[-–to]+\s*fri)\b/i.test(cleaned)) {
    rruleText = "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR";
    cleaned = cleaned.replace(
      /\b(?:on\s+)?(?:weekdays|every\s+weekday|mon\s*[-–to]+\s*fri)\b/gi,
      " "
    );
  } else if (/\b(?:weekends|every\s+weekend)\b/i.test(cleaned)) {
    rruleText = "FREQ=WEEKLY;BYDAY=SA,SU";
    cleaned = cleaned.replace(/\b(?:on\s+)?(?:weekends|every\s+weekend)\b/gi, " ");
  } else if (/\b(?:daily|every\s+day|everyday|each\s+day)\b/i.test(cleaned)) {
    rruleText = "FREQ=DAILY;INTERVAL=1";
    cleaned = cleaned.replace(
      /\b(?:daily|every\s+day|everyday|each\s+day)\b/gi,
      " "
    );
  } else if (/\b(?:weekly|every\s+week)\b/i.test(cleaned)) {
    rruleText = "FREQ=WEEKLY;INTERVAL=1";
    cleaned = cleaned.replace(/\b(?:weekly|every\s+week)\b/gi, " ");
  }

  // Multi-weekday list e.g. "on Mon, Wed, Fri" or "Mondays and Wednesdays"
  const weekdayTokens = Array.from(
    cleaned.matchAll(
      /\b(mon(?:day)?s?|tue(?:s|sday)?s?|wed(?:nesday)?s?|thu(?:r|rs|rsday)?s?|fri(?:day)?s?|sat(?:urday)?s?|sun(?:day)?s?)\b/gi
    )
  );
  if (!rruleText && weekdayTokens.length >= 2) {
    const byDays = Array.from(
      new Set(
        weekdayTokens
          .map((m) => WEEKDAY_MAP[m[1]!.toLowerCase()]?.rrule)
          .filter(Boolean)
      )
    );
    if (byDays.length >= 2) {
      rruleText = `FREQ=WEEKLY;BYDAY=${byDays.join(",")}`;
      cleaned = cleaned
        .replace(
          /\b(?:on|every)\s+(?:(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(?:day)?s?(?:\s*(?:,|and|&)\s*)?)+/gi,
          " "
        )
        .replace(/\b(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(?:day)?s?\b/gi, " ");
    }
  } else if (!targetDate && !rruleText && weekdayTokens.length === 1) {
    const token = weekdayTokens[0]![1]!.toLowerCase();
    const isPluralEvery =
      token.endsWith("s") ||
      /\bevery\s+/i.test(cleaned.slice(0, weekdayTokens[0]!.index ?? 0));
    const entry = WEEKDAY_MAP[token];
    if (entry) {
      if (isPluralEvery) {
        rruleText = `FREQ=WEEKLY;BYDAY=${entry.rrule}`;
      } else {
        targetDate = nextLocalDateForJsWeekday(todayLocal, entry.jsDay);
      }
      cleaned = cleaned.replace(
        new RegExp(`\\b(?:on|next|this|every)?\\s*${weekdayTokens[0]![1]}\\b`, "i"),
        " "
      );
    }
  }

  if (!targetDate) {
    if (/\btomorrow\b/i.test(cleaned)) {
      targetDate = format(addDays(parseISO(todayLocal), 1), "yyyy-MM-dd");
      cleaned = cleaned.replace(/\btomorrow\b/gi, " ");
    } else if (/\btoday\b/i.test(cleaned)) {
      targetDate = todayLocal;
      cleaned = cleaned.replace(/\btoday\b/gi, " ");
    }
  }

  if (rruleText && !isValidRRule(rruleText)) {
    rruleText = null;
  }

  return {
    rruleText,
    targetDate,
    cleaned: cleaned.replace(/\s+/g, " ").trim(),
  };
}

function extractMoneyAmount(
  clause: string,
  defaultCurrency: string
): { amountMinor: number; currency: string; matchedText: string } | null {
  const m = clause.match(
    /(?:(₹|rs\.?|inr|\$|usd|€|eur|£|gbp|sgd|aed)\s*)?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?:\s*(inr|usd|eur|gbp|sgd|aed|rupees?|dollars?))?/i
  );
  if (!m) return null;
  const fullNumber = `${m[2]!.replace(/,/g, "")}${m[3] ? `.${m[3]}` : ""}`;
  const symbolRaw = (m[1] || m[4] || "").toLowerCase();
  let currency = defaultCurrency.toUpperCase();
  if (symbolRaw.includes("₹") || symbolRaw.startsWith("rs") || symbolRaw.includes("inr") || symbolRaw.includes("rupee")) {
    currency = "INR";
  } else if (symbolRaw.includes("$") || symbolRaw.includes("usd") || symbolRaw.includes("dollar")) {
    currency = "USD";
  } else if (symbolRaw.includes("€") || symbolRaw.includes("eur")) {
    currency = "EUR";
  } else if (symbolRaw.includes("£") || symbolRaw.includes("gbp")) {
    currency = "GBP";
  } else if (symbolRaw.includes("aed")) {
    currency = "AED";
  } else if (symbolRaw.includes("sgd")) {
    currency = "SGD";
  }
  try {
    return {
      amountMinor: parseMajorToMinor(fullNumber, currency),
      currency,
      matchedText: m[0],
    };
  } catch {
    return null;
  }
}

function normalizeTitle(raw: string): string {
  const cleaned = raw
    .replace(/^[\s,;:-]+|[\s,;:-]+$/g, "")
    .replace(/^(?:i\s+|we\s+|my\s+)?(?:need\s+to\s+|have\s+to\s+|will\s+|go\s+to\s+|do\s+)?/i, "")
    .replace(/^(?:at|on|by|for)\s+/i, "")
    .replace(/\s+(?:at|on|by|for)$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

/**
 * Splits a multi-sentence/multi-clause paragraph into actionable clauses while
 * keeping comma-separated grocery items ("buy 5kg rice, 2L milk") and weekday lists
 * ("on Mon, Wed, Fri") intact.
 */
export function splitScheduleClauses(paragraph: string): string[] {
  const normalized = paragraph
    .replace(/\r\n/g, "\n")
    .replace(/(\d)\.(\d{2}\s*(?:am|pm))/gi, "$1:$2");

  const primaryChunks = normalized
    .split(/\n+|;+|\.(?!\d)(?=\s|$)/)
    .map((s) => s.trim())
    .filter(Boolean);

  const clauses: string[] = [];
  const clauseBoundaryRegex =
    /(?:,\s*(?:and\s+)?(?:then\s+)?|\s+and\s+then\s+|\s+then\s+)(?=(?:i\s+|wake\s+|sleep\s+|bedtime|remind\s+|alert\s+|alarm\s+|buy\s+|shop|grocery|groceries|ration|breakfast|lunch|dinner|snack|eat\s+|ate\s+|meal|calorie|task:|todo:|habit:|goal:|budget|wallet|spent\s+|spend\s+|paid\s+|received\s+|earned\s+|complete\s+|mark\s+|log\s+|meditate|gym|workout|work\s+|study|read\s+|dentist|doctor|meeting|call\s+))/i;

  for (const chunk of primaryChunks) {
    const subParts = chunk
      .split(clauseBoundaryRegex)
      .map((s) => s.trim())
      .filter(Boolean);
    clauses.push(...subParts);
  }

  return clauses;
}

function parseGroceryItemsFromClause(clause: string): Array<{
  item_name: string;
  category: string;
  quantity: number;
  unit: RationUnit;
  estimated_unit_price_minor: number;
}> {
  const stripped = clause
    .replace(
      /^(?:create\s+)?(?:a\s+)?(?:weekly\s+|monthly\s+)?(?:grocery\s+list|shopping\s+list|ration\s+list|groceries|ration)\s*(?:for\s+[\w\s]+)?[:\-]?\s*/i,
      ""
    )
    .replace(/^(?:buy|purchase|get|order|need\s+to\s+buy)\s+/i, "")
    .replace(/\s+(?:for\s+(?:weekly|monthly)\s+(?:groceries|ration)|for\s+groceries)$/i, "")
    .trim();

  const rawItems = stripped
    .split(/,|\band\b/i)
    .map((s) => s.trim())
    .filter(Boolean);

  const parsed: Array<{
    item_name: string;
    category: string;
    quantity: number;
    unit: RationUnit;
    estimated_unit_price_minor: number;
  }> = [];

  for (const raw of rawItems) {
    const m = raw.match(
      /^(\d+(?:\.\d+)?)\s*(kg|kgs|kilograms?|kilo|g|gm|gms|grams?|l|lt|litres?|liters?|ml|packets?|pkt|packs?|pieces?|pcs?|pc|dozens?|dz)?\s+(?:of\s+)?(.+)$/i
    );
    if (m) {
      const qty = Number(m[1]) || 1;
      const unitToken = m[2]?.toLowerCase() ?? "";
      const unit: RationUnit = RATION_UNIT_ALIASES[unitToken] ?? "piece";
      const name = normalizeTitle(m[3]!);
      if (name) {
        parsed.push({
          item_name: name,
          category: "Groceries",
          quantity: qty,
          unit,
          estimated_unit_price_minor: 0,
        });
      }
    } else {
      const name = normalizeTitle(raw);
      if (name && name.length >= 2) {
        parsed.push({
          item_name: name,
          category: "Groceries",
          quantity: 1,
          unit: "piece",
          estimated_unit_price_minor: 0,
        });
      }
    }
  }

  return parsed;
}

function inferReminderCategory(text: string): ReminderCategory {
  const lower = text.toLowerCase();
  if (/\b(bill|rent|electricity|wifi|internet|emi|insurance|tax)\b/.test(lower)) {
    return "bill";
  }
  if (/\b(water|hydrate|hydration)\b/.test(lower)) return "water";
  if (/\b(meal|eat|breakfast|lunch|dinner|vitamin|meds)\b/.test(lower)) {
    return "meal";
  }
  if (/\b(grocery|groceries|ration|milk|rice|vegetables|market)\b/.test(lower)) {
    return "grocery";
  }
  if (/\b(habit|streak)\b/.test(lower)) return "habit";
  if (/\b(goal|milestone)\b/.test(lower)) return "goal";
  if (/\b(routine|morning|evening)\b/.test(lower)) return "routine";
  if (/\b(deadline|submit|due)\b/.test(lower)) return "deadline";
  return "task";
}

function inferPriority(text: string): TaskPriority {
  const lower = text.toLowerCase();
  if (/\b(urgent|asap|immediately|critical)\b/.test(lower)) return "urgent";
  if (/\b(high\s+priority|important|must|deadline)\b/.test(lower)) return "high";
  if (/\b(low\s+priority|whenever|optional)\b/.test(lower)) return "low";
  return "medium";
}

function inferGoalCategory(text: string): GoalCategory {
  const lower = text.toLowerCase();
  if (/\b(save|saving|fund|money|budget|invest|debt|inr|usd|rs|₹|\$)\b/.test(lower)) {
    return "financial";
  }
  if (/\b(run|km|weight|gym|workout|fitness|marathon|steps)\b/.test(lower)) {
    return "fitness";
  }
  if (/\b(read|book|course|learn|study|degree|cert)\b/.test(lower)) {
    return "learning";
  }
  if (/\b(project|launch|ship|work|career)\b/.test(lower)) {
    return "productivity";
  }
  return "personal";
}

function inferMealSlot(text: string): MealSlot {
  const lower = text.toLowerCase();
  if (/\bbreakfast\b/.test(lower)) return "breakfast";
  if (/\bdinner\b/.test(lower)) return "dinner";
  if (/\bsnack\b/.test(lower)) return "snack";
  return "lunch";
}

export async function parseParagraphWithLocalEngine(
  prompt: string,
  ctx: LocalParserContext
): Promise<LocalParseResult> {
  const pendingActions: PendingConfirmationAction[] = [];
  const usedToolNames: string[] = [];
  const unmatchedClauses: string[] = [];

  const clauses = splitScheduleClauses(prompt);
  let pendingWakeTime: string | undefined;
  let pendingSleepTime: string | undefined;

  async function queueTool(toolName: string, input: unknown) {
    usedToolNames.push(toolName);
    await executeValidatedAiTool(ctx.userId, toolName, input, pendingActions);
  }

  for (const rawClause of clauses) {
    const clause = rawClause.trim();
    if (!clause) continue;
    const lower = clause.toLowerCase();

    // 1. Wake / Sleep schedule preferences (may appear in the same or separate clauses)
    const wakeMatch = clause.match(
      /\b(?:wake(?:\s+up)?|get\s+up)\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i
    );
    const sleepMatch = clause.match(
      /\b(?:sleep|bed\s*time|go\s+to\s+bed)\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i
    );
    if (wakeMatch || sleepMatch) {
      if (wakeMatch) {
        const t = to24Hour(
          Number(wakeMatch[1]),
          Number(wakeMatch[2] ?? "0"),
          wakeMatch[3]
        );
        if (t) pendingWakeTime = t;
      }
      if (sleepMatch) {
        const t = to24Hour(
          Number(sleepMatch[1]),
          Number(sleepMatch[2] ?? "0"),
          sleepMatch[3] ?? (Number(sleepMatch[1]) < 12 ? "pm" : undefined)
        );
        if (t) pendingSleepTime = t;
      }
      // If the clause ONLY sets wake/sleep times, skip further classification
      const stripped = clause
        .replace(/\b(?:i\s+)?(?:wake(?:\s+up)?|get\s+up)\s+(?:at\s+)?\d{1,2}(?::\d{2})?\s*(?:am|pm)?\b/gi, "")
        .replace(/\b(?:i\s+|and\s+)?(?:sleep|bed\s*time|go\s+to\s+bed)\s+(?:at\s+)?\d{1,2}(?::\d{2})?\s*(?:am|pm)?\b/gi, "")
        .replace(/[\s,.;-]+/g, "");
      if (!stripped) continue;
    }

    // 2. Direct update / completion commands against existing workspace items
    const completeTaskMatch = clause.match(
      /^(?:complete|finish|mark\s+done|check\s+off)\s+(?:the\s+)?task\s+["']?(.+?)["']?$/i
    );
    if (completeTaskMatch) {
      const q = completeTaskMatch[1]!.toLowerCase();
      const hit = ctx.tasks.find(
        (t) => t.status !== "completed" && t.title.toLowerCase().includes(q)
      );
      if (hit) {
        await queueTool("update_task", { task_id: hit.id, status: "completed" });
        continue;
      }
    }

    const logHabitMatch = clause.match(
      /^(?:log|complete|mark)\s+habit\s+["']?(.+?)["']?(?:\s+(?:done|completed))?$/i
    );
    if (logHabitMatch) {
      const q = logHabitMatch[1]!.toLowerCase();
      const hit = ctx.habits.find((h) => h.title.toLowerCase().includes(q));
      if (hit) {
        await queueTool("log_habit", {
          habit_id: hit.id,
          log_date_local: ctx.todayLocal,
          completed: true,
          numeric_value: hit.tracking_type === "numeric" ? hit.target_value : 0,
          duration_minutes:
            hit.tracking_type === "duration" ? Math.round(hit.target_value) : 0,
          notes: "Logged via assistant",
        });
        continue;
      }
    }

    // 3. Nutrition Goals
    if (/\b(calorie\s+target|daily\s+calories|macro\s+target|nutrition\s+target|nutrition\s+goal)\b/i.test(clause)) {
      const calMatch = clause.match(/(\d{3,5})\s*(?:kcal|calories|cal)\b/i);
      const protMatch = clause.match(/(\d{1,4})\s*g?\s*protein\b/i);
      const carbMatch = clause.match(/(\d{1,4})\s*g?\s*carb/i);
      const fatMatch = clause.match(/(\d{1,4})\s*g?\s*fat\b/i);
      if (calMatch) {
        await queueTool("update_nutrition_goals", {
          daily_calories: Number(calMatch[1]),
          daily_protein_g: protMatch ? Number(protMatch[1]) : 75,
          daily_carbs_g: carbMatch ? Number(carbMatch[1]) : 250,
          daily_fat_g: fatMatch ? Number(fatMatch[1]) : 65,
        });
        continue;
      }
    }

    // 4. Reminders ("remind me to ...", "alarm for ...")
    if (/\b(remind\s+me|reminder|alert\s+me|alarm)\b/i.test(clause)) {
      const { startTime, cleaned: c1 } = extractTimeRangeAndDuration(clause);
      const { rruleText, targetDate, cleaned: c2 } = extractDateAndRRule(
        c1,
        ctx.todayLocal
      );
      const title = normalizeTitle(
        c2.replace(/\b(?:please\s+)?(?:remind\s+me\s+(?:to\s+)?|set\s+(?:a\s+)?reminder\s+(?:for|to)?\s*|alert\s+me\s+(?:to\s+)?|alarm\s+(?:for|to)?\s*)/gi, "")
      );
      if (title) {
        const localDate = targetDate ?? ctx.todayLocal;
        const localTime = startTime ?? "09:00";
        await queueTool("create_reminder", {
          title,
          category: inferReminderCategory(title),
          remind_at: localDateTimeToUtcIso(localDate, localTime, ctx.timezone),
          rrule_text: rruleText,
          timezone: ctx.timezone,
          notes: "",
        });
        continue;
      }
    }

    // 5. Nutrition Meal Planning or Food Logging (skip finance expense/income phrases like "Spent 250 on lunch")
    if (
      /\b(breakfast|lunch|dinner|snack|kcal|calories|protein|plan\s+(?:a\s+)?meal|ate\s+|eat\s+)\b/i.test(
        clause
      ) &&
      !/\b(buy|shopping\s+list|grocery\s+list|ration\s+list|spent|paid|cost|budget|wallet|received|earned|salary|bill)\b/i.test(
        clause
      )
    ) {
      const slot = inferMealSlot(clause);
      const { targetDate, cleaned: cDate } = extractDateAndRRule(
        clause,
        ctx.todayLocal
      );
      const calMatch = cDate.match(/(\d{2,5})\s*(?:kcal|calories|cal)\b/i);
      const protMatch = cDate.match(/(\d{1,4})\s*g?\s*protein\b/i);
      const carbMatch = cDate.match(/(\d{1,4})\s*g?\s*carb/i);
      const fatMatch = cDate.match(/(\d{1,4})\s*g?\s*fat\b/i);
      const { startTime, cleaned: cClean } = extractTimeRangeAndDuration(cDate);

      let foodName = cClean
        .replace(/\([^)]*\)/g, " ")
        .replace(/\b\d{2,5}\s*(?:kcal|calories|cal)\b/gi, " ")
        .replace(/\b\d{1,4}\s*g?\s*(?:protein|carbs?|fat)\b/gi, " ")
        .replace(
          /\b(?:for\s+)?(?:breakfast|lunch|dinner|snack)\b\s*[:\-]?\s*/gi,
          " "
        )
        .replace(/^(?:plan\s+(?:meal\s+)?|eat\s+|ate\s+|have\s+|had\s+)/i, " ");
      foodName = normalizeTitle(foodName);

      if (foodName) {
        if (/\bplan\b/i.test(clause) || (/\bwith\b/i.test(lower) && !calMatch)) {
          const withMatch = clause.match(/\bwith\s+(.+)$/i);
          const ingredients = withMatch
            ? parseGroceryItemsFromClause(withMatch[1]!).map((ing) => ({
                name: ing.item_name,
                quantity: ing.quantity,
                unit: ing.unit,
              }))
            : [];
          const cleanMealTitle = withMatch
            ? normalizeTitle(foodName.replace(/\bwith\s+.+$/i, "")) || foodName
            : foodName;
          await queueTool("create_meal", {
            title: cleanMealTitle,
            meal_slot: slot,
            planned_date_local: targetDate ?? ctx.todayLocal,
            notes: "",
            ingredients_json: ingredients,
            push_to_shopping_list: false,
          });
        } else {
          const loggedDate = targetDate ?? ctx.todayLocal;
          const loggedTime =
            startTime ??
            (slot === "breakfast"
              ? "08:30"
              : slot === "lunch"
                ? "13:00"
                : slot === "dinner"
                  ? "20:00"
                  : "17:00");
          await queueTool("log_meal_entry", {
            food_name: foodName,
            meal_slot: slot,
            servings: 1,
            calories: calMatch ? Number(calMatch[1]) : 400,
            protein_g: protMatch ? Number(protMatch[1]) : 15,
            carbs_g: carbMatch ? Number(carbMatch[1]) : 45,
            fat_g: fatMatch ? Number(fatMatch[1]) : 12,
            is_estimated: !calMatch,
            logged_at: localDateTimeToUtcIso(loggedDate, loggedTime, ctx.timezone),
          });
        }
        continue;
      }
    }

    // 6. Ration / Groceries / Shopping Lists
    if (
      !/\b(spent|spend|paid|cost|expense)\b/i.test(clause) &&
      /\b(buy|grocery\s+list|groceries|shopping\s+list|ration(?:\s+list)?)\b/i.test(
        clause
      )
    ) {
      const items = parseGroceryItemsFromClause(clause);
      if (items.length > 0) {
        const isMonthly = /\bmonthly|ration\b/i.test(clause);
        const addToExisting = /\badd\s+to\b/i.test(clause) && ctx.shoppingLists[0];
        if (addToExisting && ctx.shoppingLists[0]) {
          await queueTool("add_shopping_list_items", {
            list_id: ctx.shoppingLists[0].id,
            items,
          });
        } else {
          await queueTool("create_shopping_list", {
            title: isMonthly ? "Monthly Ration" : "Weekly Groceries",
            list_type: isMonthly ? "monthly_ration" : "weekly",
            is_template: false,
            items,
          });
        }
        continue;
      }
    }

    // 7. Finance (Budgets, Wallets, Recurring Bills/Income, Transactions)
    if (/\bwallet\b/i.test(clause)) {
      const money = extractMoneyAmount(clause, ctx.currency);
      const name = normalizeTitle(
        clause
          .replace(money?.matchedText ?? "", "")
          .replace(/\b(?:create|add|new|with|balance|opening|wallet)\b/gi, " ")
      );
      if (name) {
        await queueTool("create_wallet", {
          name,
          type: /\bupi\b/i.test(lower)
            ? "upi"
            : /\bcash\b/i.test(lower)
              ? "cash"
              : /\bcard\b/i.test(lower)
                ? "card"
                : /\bsavings\b/i.test(lower)
                  ? "savings"
                  : "bank",
          currency: money?.currency ?? ctx.currency,
          opening_balance_minor: money?.amountMinor ?? 0,
        });
        continue;
      }
    }

    if (/\bbudget\b/i.test(clause)) {
      const money = extractMoneyAmount(clause, ctx.currency);
      if (money && money.amountMinor > 0) {
        const ym = ctx.todayLocal.slice(0, 7);
        const [y, m] = ym.split("-").map(Number);
        const lastDay = new Date(Date.UTC(y!, m!, 0)).getUTCDate();
        const name =
          normalizeTitle(
            clause
              .replace(money.matchedText, "")
              .replace(/\b(?:set|create|add|a|my|of|for|monthly|budget)\b/gi, " ")
          ) || `${ym} Monthly Budget`;
        await queueTool("create_budget", {
          name: name.includes("Budget") ? name : `${name} Budget`,
          period_type: "monthly",
          period_start: `${ym}-01`,
          period_end: `${ym}-${String(lastDay).padStart(2, "0")}`,
          total_limit_minor: money.amountMinor,
          currency: money.currency,
          alert_threshold_pct: 80,
        });
        continue;
      }
    }

    const { rruleText: finRrule, targetDate: finDate, cleaned: finClean } =
      extractDateAndRRule(clause, ctx.todayLocal);
    if (
      finRrule &&
      /\b(rent|bill|subscription|salary|emi|insurance|utility|utilities|internet|netflix|gym\s+membership|income|expense)\b/i.test(
        clause
      )
    ) {
      const money = extractMoneyAmount(clause, ctx.currency);
      if (money && money.amountMinor > 0) {
        const isIncome = /\b(salary|income|paycheck|stipend)\b/i.test(lower);
        const title =
          normalizeTitle(
            finClean
              .replace(money.matchedText, "")
              .replace(/\b(?:recurring\s+(?:bill|expense|income)|bill|on\s+the)\b/gi, " ")
          ) || (isIncome ? "Monthly Income" : "Recurring Bill");
        await queueTool("create_recurring_transaction", {
          title,
          type: isIncome ? "income" : "expense",
          amount_minor: money.amountMinor,
          currency: money.currency,
          category_name: isIncome ? "Income" : "Bills",
          rrule_text: finRrule,
          timezone: ctx.timezone,
          next_run_at: localDateTimeToUtcIso(
            finDate ?? ctx.todayLocal,
            "09:00",
            ctx.timezone
          ),
        });
        continue;
      }
    }

    if (
      /\b(spent|spend|paid|bought|expense|cost|received|earned|income|salary)\b/i.test(
        clause
      )
    ) {
      const money = extractMoneyAmount(clause, ctx.currency);
      if (money && money.amountMinor > 0) {
        const isIncome = /\b(received|earned|income|salary)\b/i.test(lower);
        const isPlannedFuture = /\bspend\b/i.test(lower) && !/\bspent\b/i.test(lower);
        const title =
          normalizeTitle(
            finClean
              .replace(money.matchedText, "")
              .replace(/\b(?:i\s+|spent|spend|paid|bought|received|earned|for|on)\b/gi, " ")
          ) || (isIncome ? "Income" : "Expense");
        await queueTool("create_transaction", {
          merchant_or_title: title,
          amount_minor: money.amountMinor,
          type: isIncome ? "income" : "expense",
          status: isPlannedFuture ? "planned" : "actual",
          category_name: isIncome ? "Income" : "General",
          payment_method: "upi",
          currency: money.currency,
          occurred_at: localDateTimeToUtcIso(
            finDate ?? ctx.todayLocal,
            "12:00",
            ctx.timezone
          ),
          notes: "Added via schedule paragraph",
        });
        continue;
      }
    }

    // 8. Goals ("goal: save 100000 INR by 2027-06-30", "target: run 100 km")
    if (
      /^(?:(?:create|add|new|set)\s+)?(?:a\s+)?(?:goal|target)\b[:\-]?/i.test(
        clause
      ) ||
      /\bmy\s+goal\s+(?:is\s+)?to\b/i.test(clause)
    ) {
      const { targetDate, cleaned: gClean } = extractDateAndRRule(
        clause,
        ctx.todayLocal
      );
      const numMatch = gClean.match(
        /(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(inr|usd|eur|gbp|km|miles?|books?|pages?|hours?|kg|%)?/i
      );
      const targetVal = numMatch
        ? Number(numMatch[1]!.replace(/,/g, "")) || 100
        : 100;
      const unitLabel = numMatch?.[2]?.trim() || "%";
      const title =
        normalizeTitle(
          gClean.replace(
            /^(?:(?:create|add|new|set)\s+)?(?:a\s+)?(?:goal|target)\s*[:\-]?\s*|\bmy\s+goal\s+(?:is\s+)?to\s*/i,
            ""
          )
        ) || "Personal Goal";

      await queueTool("create_goal", {
        title,
        description: "",
        category: inferGoalCategory(clause),
        target_value: targetVal,
        current_value: 0,
        unit_label: unitLabel,
        deadline: targetDate,
      });
      continue;
    }

    // 9. Habits ("habit: read 20 pages daily", "track drinking 8 glasses of water daily")
    if (
      /^(?:(?:create|add|new|track)\s+)?(?:a\s+)?habit\b[:\-]?|\b(?:track|habit\s+of)\b/i.test(
        clause
      )
    ) {
      const { rruleText, cleaned: hDateClean } = extractDateAndRRule(
        clause,
        ctx.todayLocal
      );
      const { durationMinutes, cleaned: hClean } =
        extractTimeRangeAndDuration(hDateClean);
      const numUnitMatch = hClean.match(
        /(\d+(?:\.\d+)?)\s+(pages?|glasses?|liters?|litres?|km|steps?|times?|reps?)/i
      );
      const cleanedTitle = normalizeTitle(
        hClean.replace(
          /^(?:(?:create|add|new)\s+)?(?:a\s+)?(?:habit\s*[:\-]?\s*|track\s+)/i,
          ""
        )
      );
      if (cleanedTitle) {
        const trackingType = durationMinutes
          ? "duration"
          : numUnitMatch
            ? "numeric"
            : "boolean";
        await queueTool("create_habit", {
          title: cleanedTitle,
          description: "",
          tracking_type: trackingType,
          target_value: durationMinutes
            ? durationMinutes
            : numUnitMatch
              ? Number(numUnitMatch[1]) || 1
              : 1,
          unit_label: durationMinutes
            ? "minutes"
            : numUnitMatch
              ? numUnitMatch[2]!
              : "check",
          rrule_text: rruleText ?? "FREQ=DAILY;INTERVAL=1",
          timezone: ctx.timezone,
        });
        continue;
      }
    }

    // 10. Multi-step Routine ("Morning routine from 6:45 to 7:15 AM: meditation 15 mins, stretching 15 mins")
    const routineStepSplit = clause.match(
      /^(.+?routine.*?)(?<!\d):(?!\d)\s*(.+)$/i
    );
    if (routineStepSplit) {
      const headerRaw = routineStepSplit[1]!;
      const stepsRaw = routineStepSplit[2]!;
      const headerTime = extractTimeRangeAndDuration(headerRaw);
      const headerDateRule = extractDateAndRRule(
        headerTime.cleaned,
        ctx.todayLocal
      );
      const routineTitle = normalizeTitle(headerDateRule.cleaned) || "Daily Routine";
      const stepParts = stepsRaw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      let offset = 0;
      const steps = stepParts.map((sp) => {
        const stepDur = extractTimeRangeAndDuration(sp);
        const mins = stepDur.durationMinutes ?? 15;
        const step = {
          title: normalizeTitle(stepDur.cleaned) || sp,
          duration_minutes: mins,
          time_offset_minutes: offset,
          notes: "",
        };
        offset += mins;
        return step;
      });
      await queueTool("create_routine", {
        title: routineTitle,
        description: "",
        start_time_local: headerTime.startTime ?? "07:00",
        rrule_text: headerDateRule.rruleText ?? "FREQ=DAILY;INTERVAL=1",
        timezone: ctx.timezone,
        is_paused: false,
        steps,
      });
      continue;
    }

    // 11. Single-block Routines vs Tasks
    const {
      startTime,
      durationMinutes,
      cleaned: timeCleaned,
    } = extractTimeRangeAndDuration(clause);
    const {
      rruleText,
      targetDate,
      cleaned: finalCleaned,
    } = extractDateAndRRule(timeCleaned, ctx.todayLocal);

    const isExplicitTask =
      /^(?:(?:create|add|new|schedule)\s+)?(?:a\s+)?(?:task|todo)\b/i.test(
        clause
      );
    const cleanActionTitle = normalizeTitle(
      finalCleaned.replace(
        /^(?:(?:create|add|new|schedule)\s+)?(?:a\s+)?(?:task|todo)\s*[:\-]?\s*/i,
        ""
      )
    );
    if (!cleanActionTitle) {
      unmatchedClauses.push(clause);
      continue;
    }

    const looksLikeRoutine =
      Boolean(rruleText) &&
      !isExplicitTask &&
      Boolean(startTime || /\broutine\b/i.test(clause));

    if (looksLikeRoutine) {
      const mins = durationMinutes ?? 30;
      await queueTool("create_routine", {
        title: cleanActionTitle,
        description: "",
        start_time_local: startTime ?? "07:00",
        rrule_text: rruleText ?? "FREQ=DAILY;INTERVAL=1",
        timezone: ctx.timezone,
        is_paused: false,
        steps: [
          {
            title: cleanActionTitle,
            duration_minutes: mins,
            time_offset_minutes: 0,
            notes: "",
          },
        ],
      });
      continue;
    }

    if (
      startTime ||
      targetDate ||
      rruleText ||
      durationMinutes ||
      isExplicitTask
    ) {
      const taskDate = targetDate ?? ctx.todayLocal;
      const startIso = startTime
        ? localDateTimeToUtcIso(taskDate, startTime, ctx.timezone)
        : targetDate
          ? localDateTimeToUtcIso(targetDate, "18:00", ctx.timezone)
          : null;
      const mins = durationMinutes ?? (startTime ? 45 : 30);
      const endIso = startIso
        ? new Date(new Date(startIso).getTime() + mins * 60_000).toISOString()
        : null;

      await queueTool("create_task", {
        title: cleanActionTitle,
        category: /\b(work|meeting|deep focus|sprint|office|study|code)\b/i.test(
          clause
        )
          ? "Work"
          : /\b(dentist|doctor|gym|health|walk|meditat)\b/i.test(clause)
            ? "Health"
            : "Personal",
        priority: inferPriority(clause),
        status: "todo",
        due_at: endIso ?? startIso,
        start_at: startIso,
        end_at: endIso,
        estimated_minutes: mins,
        rrule_text: rruleText,
        timezone: ctx.timezone,
        notes: "",
      });
      continue;
    }

    unmatchedClauses.push(clause);
  }

  // Merge wake/sleep schedule preferences into a single action if detected
  if (pendingWakeTime || pendingSleepTime) {
    await queueTool("update_schedule_preferences", {
      ...(pendingWakeTime ? { wake_time_local: pendingWakeTime } : {}),
      ...(pendingSleepTime ? { sleep_time_local: pendingSleepTime } : {}),
    });
  }

  const summaryText = pendingActions.length
    ? `Parsed ${pendingActions.length} action(s) from your schedule paragraph${
        unmatchedClauses.length
          ? ` (skipped ${unmatchedClauses.length} unrecognized phrase(s))`
          : ""
      }.`
    : "I couldn't recognize structured schedule items in that message. Try phrasing like: \"Wake up at 6:30 AM, gym 7:30-8:30 AM Mon/Wed/Fri, dentist Friday at 4pm, buy 5kg rice and 2 litre milk, budget 25000 INR\" — or connect an LLM key in AI Provider Config for open-ended conversation.";

  return {
    pendingActions,
    usedToolNames,
    unmatchedClauses,
    summaryText,
  };
}
