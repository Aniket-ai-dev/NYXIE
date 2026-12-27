import type { ModuleKey } from "@/lib/config";
import type { EnabledModulesMap } from "@/types/database";
import type { MascotPose } from "./NyxeCoachMascot";

export interface MascotFeatureStep {
  id: string;
  href: string;
  moduleKey?: ModuleKey;
  badgeLabel: string;
  title: string;
  mascotSays: string;
  tryHereTip: string;
  targetSelector: string;
  pose: MascotPose;
}

export const MASCOT_FEATURE_STEPS: MascotFeatureStep[] = [
  {
    id: "week-strip",
    href: "/dashboard",
    badgeLabel: "HOME · WEEK STRIP",
    title: "Your 7-Day Week Strip",
    mascotSays:
      "Start right here! This top calendar bar shows the current week with tiny dots wherever tasks, routines, or bills are scheduled.",
    tryHereTip:
      "Tap any weekday pill (SUN–SAT) behind me to filter today's timeline cleanly.",
    targetSelector: '[data-tour-step="week-strip"]',
    pose: "point",
  },
  {
    id: "hero-countdown",
    href: "/dashboard",
    badgeLabel: "HOME · COUNTDOWN FOCUS",
    title: "Live Focus Countdown",
    mascotSays:
      "No guessing what comes next—I automatically put your highest-priority task or goal front-and-center with a live Days : Hours : Mins timer.",
    tryHereTip:
      "When you finish an item, type an optional note and hit \"I'm Done!\" right inside this card.",
    targetSelector: '[data-tour-step="hero-countdown"]',
    pose: "wave",
  },
  {
    id: "timeline-analytics",
    href: "/dashboard",
    badgeLabel: "HOME · TIMELINE & MIX",
    title: "Unified Timeline & Activity Stats",
    mascotSays:
      "Everything—tasks, routines, bills, and reminders—flows into one calm timeline here, paired with live completion rings right underneath.",
    tryHereTip:
      "Switch Card | Block | Table views or use the ALL / TASKS / ROUTINES / BILLS filter tabs.",
    targetSelector: '[data-tour-step="timeline"]',
    pose: "point",
  },
  {
    id: "finance",
    href: "/finance",
    moduleKey: "finance",
    badgeLabel: "FINANCE · EXACT LEDGER",
    title: "Wallets, Budgets & Real Spending",
    mascotSays:
      "Now let's look at Money! Every rupee or dollar stays integer-exact here. Planned items never touch your real bank balance until marked Actual.",
    tryHereTip:
      "Start by typing your first wallet name (e.g. Primary UPI) into the highlighted form, then explore Budgets or + Expense!",
    targetSelector: "#wallet-name",
    pose: "point",
  },
  {
    id: "ration",
    href: "/ration",
    moduleKey: "ration",
    badgeLabel: "RATION · BUDGET GUARD",
    title: "Monthly Groceries & Checkout Confirmation",
    mascotSays:
      "Build your monthly grocery lists peacefully here! Planned lists won't deduct from Finance until you tap Confirm Purchase after shopping.",
    tryHereTip:
      "Open Product Catalogue to save staple prices, or Shopping Lists to create your basket.",
    targetSelector: "main h1",
    pose: "calm",
  },
  {
    id: "tasks",
    href: "/tasks",
    moduleKey: "routine",
    badgeLabel: "TASKS · DEADLINES",
    title: "Tasks, Star Priorities & Snoozes",
    mascotSays:
      "Capture errands, bills, or deep work with priority stars, subtasks, and local deadlines—so they show up automatically in your Home Countdown!",
    tryHereTip:
      "Type a quick task title into the highlighted field and hit Add Task whenever you're ready.",
    targetSelector: "#task-title",
    pose: "point",
  },
  {
    id: "routines",
    href: "/routines",
    moduleKey: "routine",
    badgeLabel: "ROUTINES · RFC 5545",
    title: "Daily Timezone-Locked Routines",
    mascotSays:
      "Morning and evening routines stay locked to your local wall-clock time (e.g. 07:00) using RFC 5545 rules, even across travel or DST shifts.",
    tryHereTip:
      "Create a reusable checklist here (like Morning Clarity) to tick steps off cleanly every day.",
    targetSelector: "#routine-title",
    pose: "calm",
  },
  {
    id: "calendar",
    href: "/calendar",
    moduleKey: "routine",
    badgeLabel: "CALENDAR & REMINDERS",
    title: "Full Monthly Grid & Snoozeable Alerts",
    mascotSays:
      "Want the zoomed-out monthly picture? Calendar plots every routine, deadline, bill, and reminder across the whole month.",
    tryHereTip:
      "You can also visit Reminders or Inbox from the sidebar/More sheet to set Web Push quiet hours.",
    targetSelector: "main h1",
    pose: "point",
  },
  {
    id: "habits",
    href: "/habits",
    moduleKey: "habits",
    badgeLabel: "HABITS · STREAKS",
    title: "Daily Habit Streaks",
    mascotSays:
      "Tiny daily wins add up fast! Track yes/no, numeric, or timed habits right here with zero clutter.",
    tryHereTip:
      "Add your first habit in one line above, then check it off daily to climb your streak badge.",
    targetSelector: "#habit-title",
    pose: "wave",
  },
  {
    id: "goals",
    href: "/goals",
    moduleKey: "goals",
    badgeLabel: "GOALS · MILESTONES",
    title: "Personal Goals & Progress",
    mascotSays:
      "Pair day-to-day habits with long-term Goals—savings reserves, reading lists, or health milestones—with visual progress bars.",
    tryHereTip:
      "Add a goal title and target above to start tracking milestones.",
    targetSelector: "#goal-title",
    pose: "point",
  },
  {
    id: "nutrition",
    href: "/nutrition",
    moduleKey: "nutrition",
    badgeLabel: "NUTRITION · MEAL LINK",
    title: "Food Log & Meal-to-Ration",
    mascotSays:
      "Track calories and macros optionally here—and send planned meal ingredients directly into your Ration shopping list in one click!",
    tryHereTip:
      "Use Meal Planner for weekly recipes or Log Food for quick daily entries.",
    targetSelector: "main h1",
    pose: "calm",
  },
  {
    id: "assistant",
    href: "/assistant",
    moduleKey: "ai",
    badgeLabel: "AI · CONFIRMATION GATE",
    title: "Optional BYOK AI Assistant",
    mascotSays:
      "NYXIE never requires AI—you stay in 100% manual control! If you add your own OpenAI/Anthropic/Gemini key, AI can draft actions that still ask your permission first.",
    tryHereTip:
      "Configure your optional key in AI Config anytime, or keep Manual Mode active forever.",
    targetSelector: "main h1",
    pose: "calm",
  },
  {
    id: "profile",
    href: "/profile",
    badgeLabel: "ALL SET · YOUR SPACE",
    title: "Offline Sync, Export & You're Ready!",
    mascotSays:
      "You've seen the whole NYXIE workspace! Export your complete JSON backup anytime here, adjust preferences in Settings, and keep working offline via IndexedDB sync.",
    tryHereTip:
      "Hit Finish Tour to jump straight into your organized, calmer day—and tap Guide anytime to replay me!",
    targetSelector: "main h1",
    pose: "celebrate",
  },
];

export function filterMascotSteps(
  enabledModules: EnabledModulesMap
): MascotFeatureStep[] {
  return MASCOT_FEATURE_STEPS.filter((step) => {
    if (!step.moduleKey) return true;
    // AI Assistant screen stays reachable to explain Manual Mode vs BYOK
    if (step.moduleKey === "ai") return true;
    return Boolean(enabledModules[step.moduleKey]);
  });
}
