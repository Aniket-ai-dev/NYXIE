import type {
  AnalyticsSummaryData,
  HeroFocusData,
  TimelineItem,
} from "@/components/dashboard/types";

export type DemoStepId =
  | "overview"
  | "countdown"
  | "timeline"
  | "finance"
  | "ration"
  | "routines"
  | "habits-goals"
  | "nutrition"
  | "ai-gate"
  | "offline-sync";

export interface DemoStepSpec {
  id: DemoStepId;
  stepNumber: number;
  shortLabel: string;
  moduleTag: string;
  tone: "yellow" | "blue" | "lavender" | "pink" | "salmon" | "cyan" | "mint";
  title: string;
  howItWorks: string;
  howToOperate: [string, string, string];
  tryPrompt: string;
}

export const DEMO_STEPS: DemoStepSpec[] = [
  {
    id: "overview",
    stepNumber: 1,
    shortLabel: "Overview",
    moduleTag: "WORKSPACE ARCHITECTURE",
    tone: "yellow",
    title: "One Connected Space — Mobile Dock & Desktop Rail",
    howItWorks:
      "NYXIE keeps money, groceries, daily routines, habits, goals, nutrition, and optional AI in one manual-first workspace. Everything starts zero-friction with local-first speed.",
    howToOperate: [
      "On mobile, jump across Home, Tasks, Finance, Ration, and More via the floating pill dock.",
      "On desktop, switch modules cleanly from the #F4D738 yellow right-hand navigation rail.",
      "Tap Quick Add (+) anywhere to create an expense, task, ration list, habit, or meal.",
    ],
    tryPrompt: "Tap any quick-jump chip below to zoom straight into a workflow.",
  },
  {
    id: "countdown",
    stepNumber: 2,
    shortLabel: "Countdown",
    moduleTag: "WEEK STRIP & HERO FOCUS",
    tone: "salmon",
    title: "Live Countdown Focus & 7-Day Week Strip",
    howItWorks:
      "NYXIE automatically elevates your most urgent open task, reminder, routine, or goal into a live Days : Hours : Mins focus card synced to your 7-day calendar strip.",
    howToOperate: [
      "Tap any day (SUN–SAT) in the Week Strip to inspect that day's dot-marked events.",
      "Type an optional quick completion note inside the focus card.",
      "Hit \"I'm Done!\" to complete the item and advance automatically to the next priority.",
    ],
    tryPrompt: "Pick another day in the Week Strip or click \"I'm Done!\" below.",
  },
  {
    id: "timeline",
    stepNumber: 3,
    shortLabel: "Timeline",
    moduleTag: "UNIFIED SCHEDULE",
    tone: "lavender",
    title: "Unified Timeline (Card | Block | Table)",
    howItWorks:
      "Tasks, RFC 5545 routines, recurring bills, and time-locked reminders merge into one chronological timeline anchored safely to your IANA timezone.",
    howToOperate: [
      "Switch layouts between Card, Block, and Table modes depending on screen space.",
      "Filter items by ALL, TASKS, ROUTINES, or BILLS in one tap.",
      "Mark items DONE directly inline without opening extra pages.",
    ],
    tryPrompt: "Toggle Card / Block / Table views or mark a timeline card Done.",
  },
  {
    id: "finance",
    stepNumber: 4,
    shortLabel: "Finance",
    moduleTag: "EXACT MINOR-UNIT MONEY",
    tone: "cyan",
    title: "Wallets, Budgets & Planned vs Actual Guard",
    howItWorks:
      "Every rupee/dollar is stored in exact integer minor units (paise/cents) so rounding bugs never occur. Only Confirmed Actual expenses reduce wallet balances and budget limits.",
    howToOperate: [
      "Add wallets (UPI, Cash, Bank) and set monthly budget limits by category.",
      "Use New Expense (+) and mark status as Planned, Reserved, or Actual.",
      "Watch remaining budget and wallet balances recalculate instantly.",
    ],
    tryPrompt: "Click \"Log ₹250 Coffee\" below to see Wallet & Budget update live.",
  },
  {
    id: "ration",
    stepNumber: 5,
    shortLabel: "Ration",
    moduleTag: "GROCERY CHECKOUT BRIDGE",
    tone: "mint",
    title: "Monthly Ration List -> Budget-Safe Checkout",
    howItWorks:
      "Drafting a grocery or monthly ration list stays purely Planned—your bank balance isn't touched until you confirm purchase after shopping, which then logs an exact Actual expense.",
    howToOperate: [
      "Add household staples from your Product Catalogue into a Shopping List.",
      "Check off items and adjust real store prices inside the basket.",
      "Tap \"Confirm Purchase\" to lock Inventory and post one clean Finance expense.",
    ],
    tryPrompt: "Click \"Confirm Purchase\" below and watch Finance update automatically!",
  },
  {
    id: "routines",
    stepNumber: 6,
    shortLabel: "Routines",
    moduleTag: "TIMEZONE-LOCKED RFC 5545",
    tone: "blue",
    title: "Daily Routines, Checklists & Snoozeable Alerts",
    howItWorks:
      "Recurring morning/evening routines use RFC 5545 rules locked to your local timezone (e.g. Asia/Kolkata), preventing DST or travel drift while grouping step checklists cleanly.",
    howToOperate: [
      "Create a routine with ordered checklist steps and preferred local time.",
      "Tick off individual steps as you move through your day.",
      "Snooze upcoming reminders by +1h when priorities shift.",
    ],
    tryPrompt: "Check off routine steps or click \"Snooze +1h\" on the alert.",
  },
  {
    id: "habits-goals",
    stepNumber: 7,
    shortLabel: "Habits & Goals",
    moduleTag: "STREAKS & MILESTONES",
    tone: "lavender",
    title: "Consistent Streaks & Milestone Tracking",
    howItWorks:
      "Pair daily yes/no, numeric, or timed habits with long-term financial, fitness, or learning Goals so small daily check-ins visibly push milestone progress bars.",
    howToOperate: [
      "Log today's habit in one tap to extend your consecutive streak.",
      "Break big goals into tracked milestones with numeric targets.",
      "Review progress bars right inside the Dashboard Analytics strip.",
    ],
    tryPrompt: "Tap \"+1 Day Streak\" or \"+₹2,500 Toward Reserve\" below.",
  },
  {
    id: "nutrition",
    stepNumber: 8,
    shortLabel: "Nutrition",
    moduleTag: "MACROS + RATION LINK",
    tone: "salmon",
    title: "Food Log & One-Click Meal-to-Ration List",
    howToOperate: [
      "Log daily meals against customizable calorie, protein, carbs, and fat targets.",
      "Plan weekly recipes inside Meal Planner.",
      "Send missing meal ingredients straight to your Monthly Ration shopping list.",
    ],
    howItWorks:
      "Optional manual nutrition tracking stays simple and fast—and connects directly to Ration so planned meals turn into buyable pantry lists without duplicate typing.",
    tryPrompt: "Log a sample Dal & Rice Bowl (+480 kcal) or push items to Ration.",
  },
  {
    id: "ai-gate",
    stepNumber: 9,
    shortLabel: "AI Gate",
    moduleTag: "OPTIONAL BYOK ASSISTANT",
    tone: "pink",
    title: "Optional BYOK AI With Mandatory Confirmation Gate",
    howItWorks:
      "AI is 100% optional and never auto-mutates your money or schedule. Bring your own OpenAI, Anthropic, or Gemini key (encrypted AES-256-GCM server-side); AI drafts actions you must explicitly confirm.",
    howToOperate: [
      "Add your own API key under Settings -> AI Config (or run completely manual).",
      "Ask the assistant to draft an expense, task, or meal summary.",
      "Review the structured preview card and click Confirm or Discard.",
    ],
    tryPrompt: "Generate an AI draft below, inspect it, and click Confirm Draft.",
  },
  {
    id: "offline-sync",
    stepNumber: 10,
    shortLabel: "Offline & Start",
    moduleTag: "PWA + EXPORT + SYNC",
    tone: "yellow",
    title: "Offline IndexedDB Queue & Ready To Launch",
    howItWorks:
      "NYXIE queues offline mutations in IndexedDB with idempotency keys and replays them automatically once reconnected—plus full JSON data export anytime from Profile.",
    howToOperate: [
      "Keep adding tasks or expenses even on flaky mobile connections.",
      "Watch the yellow Offline Sync banner replay queued items automatically online.",
      "Sign up with Google or Email to claim your personal encrypted workspace.",
    ],
    tryPrompt: "Simulate going offline, queue a draft errand, then Reconnect & Sync.",
  },
];

export interface DemoTransaction {
  id: string;
  title: string;
  category: string;
  amountMinor: number;
  status: "actual" | "planned";
  timeLabel: string;
}

export interface DemoRationItem {
  id: string;
  name: string;
  qty: string;
  priceMinor: number;
  checked: boolean;
}

export interface DemoRoutineStep {
  id: string;
  label: string;
  done: boolean;
}

export interface DemoSandboxState {
  selectedDay: string;
  focusQueue: HeroFocusData[];
  completedFocusCount: number;
  lastCompletionNote: string | null;
  timelineItems: TimelineItem[];
  walletBalanceMinor: number;
  budgetLimitMinor: number;
  budgetSpentMinor: number;
  transactions: DemoTransaction[];
  rationItems: DemoRationItem[];
  rationConfirmed: boolean;
  routineSteps: DemoRoutineStep[];
  reminderTimeLabel: string;
  reminderSnoozed: boolean;
  habitStreak: number;
  habitLoggedToday: boolean;
  goalSavedMinor: number;
  goalTargetMinor: number;
  caloriesLogged: number;
  caloriesTarget: number;
  proteinGrams: number;
  mealsLoggedCount: number;
  ingredientsSentToRation: boolean;
  aiDraftState: "idle" | "pending" | "confirmed" | "discarded";
  isOfflineSimulated: boolean;
  offlineQueuedItems: string[];
  offlineSyncedBanner: string | null;
}

export const DEMO_TODAY_LOCAL = "2026-12-27";

export function createInitialDemoState(initialNowMs: number): DemoSandboxState {
  const target1 = new Date(
    initialNowMs + (1 * 60 + 42) * 60_000
  ).toISOString();
  const target2 = new Date(
    initialNowMs + (5 * 60 + 15) * 60_000
  ).toISOString();

  return {
    selectedDay: DEMO_TODAY_LOCAL,
    focusQueue: [
      {
        id: "demo-focus-1",
        sourceId: "task-demo-1",
        kind: "task",
        title: "Review December Utility Bill & Budget",
        subtitle: "Category: Finance · Demo Focus Item",
        badgeLabel: "@finance",
        targetIso: target1,
        starRating: 4,
        metaLeft: "3 open items today",
        metaRight: "In 1h 42m",
        href: "#step-timeline",
        canCompleteDirect: true,
      },
      {
        id: "demo-focus-2",
        sourceId: "task-demo-2",
        kind: "task",
        title: "Confirm Monthly Ration Basket",
        subtitle: "Category: Groceries · Demo Next Focus",
        badgeLabel: "@ration",
        targetIso: target2,
        starRating: 3,
        metaLeft: "2 open items today",
        metaRight: "In 5h 15m",
        href: "#step-ration",
        canCompleteDirect: true,
      },
    ],
    completedFocusCount: 4,
    lastCompletionNote: null,
    timelineItems: [
      {
        id: "tl-1",
        sourceId: "task-demo-1",
        kind: "task",
        title: "Review December Utility Bill & Budget",
        subtitle: "Check UPI auto-pay & monthly target",
        localDate: DEMO_TODAY_LOCAL,
        startTime: "10:00",
        endTime: "10:45",
        durationMinutes: 45,
        category: "Finance",
        priority: "high",
        status: "pending",
        colorTone: "yellow",
        href: "#step-finance",
      },
      {
        id: "tl-2",
        sourceId: "routine-demo-1",
        kind: "routine",
        title: "Morning Clarity & Stretch (RFC 5545)",
        subtitle: "Daily recurring · Asia/Kolkata",
        localDate: DEMO_TODAY_LOCAL,
        startTime: "07:00",
        endTime: "07:30",
        durationMinutes: 30,
        category: "Routine",
        priority: "medium",
        status: "completed",
        colorTone: "blue",
        href: "#step-routines",
      },
      {
        id: "tl-3",
        sourceId: "bill-demo-1",
        kind: "bill",
        title: "Fiber Broadband Monthly Plan",
        subtitle: "Recurring bill · ₹999.00",
        localDate: "2026-12-28",
        startTime: "18:00",
        endTime: "18:15",
        durationMinutes: 15,
        category: "Bills",
        priority: "high",
        status: "planned",
        colorTone: "cyan",
        href: "#step-finance",
      },
      {
        id: "tl-4",
        sourceId: "task-demo-2",
        kind: "task",
        title: "Confirm Monthly Ration Basket",
        subtitle: "Planned until store checkout confirmation",
        localDate: DEMO_TODAY_LOCAL,
        startTime: "17:30",
        endTime: "18:15",
        durationMinutes: 45,
        category: "Ration",
        priority: "medium",
        status: "pending",
        colorTone: "mint",
        href: "#step-ration",
      },
    ],
    walletBalanceMinor: 2450000, // ₹24,500.00
    budgetLimitMinor: 1400000, // ₹14,000.00
    budgetSpentMinor: 420000, // ₹4,200.00
    transactions: [
      {
        id: "tx-1",
        title: "Fresh Produce & Greens",
        category: "Groceries",
        amountMinor: 185000,
        status: "actual",
        timeLabel: "Yesterday",
      },
      {
        id: "tx-2",
        title: "Metro Commute Pass",
        category: "Transport",
        amountMinor: 235000,
        status: "actual",
        timeLabel: "2 days ago",
      },
    ],
    rationItems: [
      {
        id: "ri-1",
        name: "Basmati Rice",
        qty: "5 kg",
        priceMinor: 62000,
        checked: true,
      },
      {
        id: "ri-2",
        name: "Toor Dal",
        qty: "2 kg",
        priceMinor: 31000,
        checked: true,
      },
      {
        id: "ri-3",
        name: "Cold-Pressed Oil",
        qty: "1 L",
        priceMinor: 24000,
        checked: false,
      },
    ],
    rationConfirmed: false,
    routineSteps: [
      { id: "rs-1", label: "Hydrate + 10 min sunlight", done: true },
      { id: "rs-2", label: "Check today's top countdown task", done: false },
      { id: "rs-3", label: "Quick ration pantry glance", done: false },
    ],
    reminderTimeLabel: "08:00 PM",
    reminderSnoozed: false,
    habitStreak: 11,
    habitLoggedToday: false,
    goalSavedMinor: 3200000, // ₹32,000
    goalTargetMinor: 5000000, // ₹50,000
    caloriesLogged: 1340,
    caloriesTarget: 2100,
    proteinGrams: 58,
    mealsLoggedCount: 2,
    ingredientsSentToRation: false,
    aiDraftState: "idle",
    isOfflineSimulated: false,
    offlineQueuedItems: [],
    offlineSyncedBanner: null,
  };
}

export function buildDemoAnalytics(state: DemoSandboxState): AnalyticsSummaryData {
  const completedCount =
    state.timelineItems.filter((t) => t.status === "completed").length +
    state.completedFocusCount;
  const pendingCount = state.timelineItems.filter(
    (t) => t.status !== "completed"
  ).length;
  const totalTasks = Math.max(1, completedCount + pendingCount);
  const rate = Math.min(100, Math.round((completedCount / totalTasks) * 100));

  return {
    completedCount,
    pendingCount,
    completionRatePct: rate,
    weeklyActivity: [
      { weekLabel: "W1", rangeLabel: "Dec 1–7", count: 8, deltaLabel: "+2" },
      { weekLabel: "W2", rangeLabel: "Dec 8–14", count: 11, deltaLabel: "+3" },
      { weekLabel: "W3", rangeLabel: "Dec 15–21", count: 9, deltaLabel: "-2" },
      {
        weekLabel: "W4",
        rangeLabel: "Dec 22–28",
        count: 12 + (state.habitLoggedToday ? 1 : 0),
        deltaLabel: state.habitLoggedToday ? "+4" : "+3",
      },
    ],
    domainBreakdown: [
      { key: "tasks", label: "Tasks", count: 6, pct: 46 },
      {
        key: "finance",
        label: "Finance",
        count: state.transactions.length + 2,
        pct: 31,
      },
      { key: "habits", label: "Habits", count: 3, pct: 23 },
    ],
  };
}
