import type { ModuleKey } from "@/lib/config";
import type { EnabledModulesMap } from "@/types/database";

export interface NavItemConfig {
  href: string;
  label: string;
  iconName:
    | "layout"
    | "wallet"
    | "shopping"
    | "utensils"
    | "calendar"
    | "clock"
    | "check"
    | "bell"
    | "inbox"
    | "flame"
    | "target"
    | "compass"
    | "sparkles"
    | "settings"
    | "user";
  moduleKey?: ModuleKey;
  mobilePrimary?: boolean;
  railSection?: "main" | "dock" | "footer";
  tone?: "yellow" | "blue" | "lavender" | "pink" | "salmon" | "cyan" | "mint";
}

export const APP_NAV_ITEMS: NavItemConfig[] = [
  {
    href: "/dashboard",
    label: "Home",
    iconName: "layout",
    mobilePrimary: true,
    railSection: "main",
    tone: "yellow",
  },
  {
    href: "/tasks",
    label: "Tasks",
    iconName: "check",
    moduleKey: "routine",
    mobilePrimary: true,
    railSection: "main",
    tone: "pink",
  },
  {
    href: "/finance",
    label: "Finance",
    iconName: "wallet",
    moduleKey: "finance",
    mobilePrimary: true,
    railSection: "main",
    tone: "cyan",
  },
  {
    href: "/ration",
    label: "Ration",
    iconName: "shopping",
    moduleKey: "ration",
    mobilePrimary: true,
    railSection: "main",
    tone: "mint",
  },
  {
    href: "/calendar",
    label: "Calendar",
    iconName: "calendar",
    moduleKey: "routine",
    railSection: "main",
    tone: "lavender",
  },
  {
    href: "/routines",
    label: "Routines",
    iconName: "clock",
    moduleKey: "routine",
    railSection: "main",
    tone: "blue",
  },
  {
    href: "/notifications",
    label: "Inbox",
    iconName: "inbox",
    railSection: "main",
    tone: "salmon",
  },
  {
    href: "/reminders",
    label: "Reminders",
    iconName: "bell",
    railSection: "main",
    tone: "yellow",
  },
  {
    href: "/habits",
    label: "Habits",
    iconName: "flame",
    moduleKey: "habits",
    railSection: "dock",
    tone: "mint",
  },
  {
    href: "/goals",
    label: "Goals",
    iconName: "target",
    moduleKey: "goals",
    railSection: "dock",
    tone: "lavender",
  },
  {
    href: "/life",
    label: "Life",
    iconName: "compass",
    railSection: "dock",
    tone: "yellow",
  },
  {
    href: "/nutrition",
    label: "Nutrition",
    iconName: "utensils",
    moduleKey: "nutrition",
    railSection: "dock",
    tone: "salmon",
  },
  {
    href: "/assistant",
    label: "AI Assistant",
    iconName: "sparkles",
    moduleKey: "ai",
    railSection: "dock",
    tone: "cyan",
  },
  {
    href: "/settings",
    label: "Settings",
    iconName: "settings",
    railSection: "dock",
    tone: "blue",
  },
  {
    href: "/profile",
    label: "Profile",
    iconName: "user",
    railSection: "footer",
    tone: "pink",
  },
];

export function filterNavByModules(
  items: NavItemConfig[],
  enabledModules: EnabledModulesMap
): NavItemConfig[] {
  return items.filter((item) => {
    if (!item.moduleKey) return true;
    // Always keep AI link accessible so users can enable or configure BYOK anytime
    if (item.moduleKey === "ai") return true;
    return enabledModules[item.moduleKey];
  });
}
