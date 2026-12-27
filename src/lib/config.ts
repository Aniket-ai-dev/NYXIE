export type ModuleKey =
  | "finance"
  | "ration"
  | "nutrition"
  | "routine"
  | "habits"
  | "goals"
  | "ai";

export interface AppBrandingConfig {
  appName: string;
  shortName: string;
  tagline: string;
  description: string;
  defaultCurrency: string;
  defaultTimezone: string;
  logoMarkText: string;
  supportEmail: string;
  theme: {
    primary: string;
    coral: string;
    peach: string;
    cream: string;
    offWhite: string;
    charcoal: string;
    gold: string;
    olive: string;
    obsidian: string;
    panel: string;
    cardDark: string;
    lemon: string;
    lavender: string;
    mint: string;
    salmon: string;
    cyan: string;
    pink: string;
    sky: string;
    butter: string;
  };
  defaultEnabledModules: Record<ModuleKey, boolean>;
}

const configuredName =
  typeof process !== "undefined" && process.env.NEXT_PUBLIC_APP_NAME?.trim()
    ? process.env.NEXT_PUBLIC_APP_NAME.trim()
    : "NYXIE";

const configuredShortName =
  typeof process !== "undefined" &&
  process.env.NEXT_PUBLIC_APP_SHORT_NAME?.trim()
    ? process.env.NEXT_PUBLIC_APP_SHORT_NAME.trim()
    : "NYXIE";

export const APP_CONFIG: AppBrandingConfig = {
  appName: configuredName,
  shortName: configuredShortName,
  tagline:
    "Your Daily Life Stack — money, rations, routines & habits in one calm hub.",
  description:
    "NYXIE replaces five separate apps with one manual-first, offline-ready Everyday Life & Household OS—unifying personal finance, monthly rations, daily routines, tasks, reminders, habits, goals, optional nutrition, and optional BYOK AI.",
  defaultCurrency: "INR",
  defaultTimezone: "Asia/Kolkata",
  logoMarkText: "NX",
  supportEmail: "support@example.com",
  theme: {
    primary: "#111111",
    coral: "#FF7A5C",
    peach: "#FFB2EF",
    cream: "#FAF6EE",
    offWhite: "#FFFDF7",
    charcoal: "#111111",
    gold: "#F4D738",
    olive: "#BAFCA2",
    obsidian: "#16161B",
    panel: "#FFFDF7",
    cardDark: "#16161B",
    lemon: "#FFDB58",
    lavender: "#C4A1FF",
    mint: "#BAFCA2",
    salmon: "#FF7A5C",
    cyan: "#69D2E7",
    pink: "#FFB2EF",
    sky: "#87CEEB",
    butter: "#FDFD96",
  },
  defaultEnabledModules: {
    finance: true,
    ration: true,
    nutrition: false,
    routine: true,
    habits: true,
    goals: true,
    ai: false,
  },
};
