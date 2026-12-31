"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  Calendar,
  CheckSquare,
  Clock,
  Flame,
  HelpCircle,
  Inbox,
  LayoutDashboard,
  LayoutGrid,
  Pencil,
  Plus,
  Settings,
  ShoppingBasket,
  Sparkles,
  Star,
  Target,
  User,
  Utensils,
  Wallet,
  ZoomIn,
} from "lucide-react";
import { APP_CONFIG } from "@/lib/config";
import { cn } from "@/lib/utils";
import { OfflineSyncBanner } from "@/components/pwa/OfflineSyncBanner";
import {
  MascotWalkthroughBanner,
  MascotWalkthroughOverlay,
  MascotWalkthroughProvider,
} from "@/components/tour/MascotWalkthroughOverlay";
import {
  HighlighterSwatch,
  NeoAvatar,
  NyxeMiniBadge,
} from "@/components/ui/neo-artwork";
import {
  BrutalBottomSheet,
  PASTEL_TONE_STYLES,
} from "@/components/ui/primitives";
import type { EnabledModulesMap } from "@/types/database";
import {
  APP_NAV_ITEMS,
  filterNavByModules,
  type NavItemConfig,
} from "./navigation";

function NavIcon({
  name,
  className,
}: {
  name: NavItemConfig["iconName"];
  className?: string;
}) {
  const props = {
    className: cn("h-[18px] w-[18px] shrink-0", className),
    "aria-hidden": true as const,
  };
  switch (name) {
    case "layout":
      return <LayoutDashboard {...props} />;
    case "wallet":
      return <Wallet {...props} />;
    case "shopping":
      return <ShoppingBasket {...props} />;
    case "utensils":
      return <Utensils {...props} />;
    case "calendar":
      return <Calendar {...props} />;
    case "clock":
      return <Clock {...props} />;
    case "check":
      return <CheckSquare {...props} />;
    case "bell":
      return <Bell {...props} />;
    case "inbox":
      return <Inbox {...props} />;
    case "flame":
      return <Flame {...props} />;
    case "target":
      return <Target {...props} />;
    case "sparkles":
      return <Sparkles {...props} />;
    case "user":
      return <User {...props} />;
    case "settings":
      return <Settings {...props} />;
  }
}

const QUICK_CREATE_LINKS = [
  { href: "/tasks", label: "Add Task", hint: "Deadline or recurring", tone: "bg-[#FFB2EF]" },
  {
    href: "/finance/transactions/new",
    label: "Add Expense / Income",
    hint: "Log transaction",
    tone: "bg-[#69D2E7]",
  },
  {
    href: "/ration/lists",
    label: "New Shopping List",
    hint: "Monthly ration or grocery",
    tone: "bg-[#BAFCA2]",
  },
  {
    href: "/reminders",
    label: "Schedule Reminder",
    hint: "Time-locked alert",
    tone: "bg-[#FFDB58]",
  },
  {
    href: "/habits",
    label: "Log Habit",
    hint: "Keep your streak alive",
    tone: "bg-[#C4A1FF]",
  },
  {
    href: "/nutrition/log",
    label: "Log Meal",
    hint: "Calories & macros",
    tone: "bg-[#FFA07A]",
  },
];

export function AppShell({
  userId = "guest",
  displayName,
  avatarUrl,
  currency = "INR",
  enabledModules,
  themeMode = "light",
  unreadNotifications = 0,
  welcomeTourCompleted = true,
  rightPanel,
  children,
}: {
  userId?: string;
  displayName: string;
  avatarUrl?: string | null;
  currency?: string;
  enabledModules: EnabledModulesMap;
  themeMode?: "light" | "dark" | "high_contrast";
  unreadNotifications?: number;
  welcomeTourCompleted?: boolean;
  rightPanel?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [previewTheme, setPreviewTheme] = useState<{
    base: "light" | "dark" | "high_contrast";
    next: "light" | "dark" | "high_contrast";
  } | null>(null);

  const activeTheme: "light" | "dark" | "high_contrast" =
    previewTheme && previewTheme.base === themeMode
      ? previewTheme.next
      : themeMode;

  useEffect(() => {
    function handleThemePreview(event: Event) {
      const custom = event as CustomEvent<
        "light" | "dark" | "high_contrast" | null
      >;
      if (!custom.detail) {
        setPreviewTheme(null);
        return;
      }
      setPreviewTheme({ base: themeMode, next: custom.detail });
    }
    window.addEventListener("nyxe:theme-preview", handleThemePreview);
    return () => {
      window.removeEventListener("nyxe:theme-preview", handleThemePreview);
    };
  }, [themeMode]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", activeTheme);
    return () => {
      document.documentElement.removeAttribute("data-theme");
    };
  }, [activeTheme]);

  useEffect(() => {
    const win = window as unknown as { __nyxieActiveUserId?: string };
    win.__nyxieActiveUserId = userId && userId !== "guest" ? userId : undefined;
    return () => {
      if (win.__nyxieActiveUserId === userId) {
        win.__nyxieActiveUserId = undefined;
      }
    };
  }, [userId]);

  function launchDashboardTour() {
    setDrawerOpen(false);
    window.dispatchEvent(new CustomEvent("nyxe:start-tour"));
  }

  const visibleNav = filterNavByModules(APP_NAV_ITEMS, enabledModules);
  const railMain = visibleNav.filter((i) => i.railSection === "main");
  const railDock = visibleNav.filter((i) => i.railSection === "dock");
  const primaryTabs = visibleNav.filter((i) => i.mobilePrimary).slice(0, 4);

  const isRouteActive = (href: string) =>
    pathname === href ||
    (href !== "/dashboard" && pathname.startsWith(`${href}/`));

  const activeNavLabel =
    visibleNav.find((n) => isRouteActive(n.href))?.label ?? "Workspace";

  const shortHandle =
    "@" +
    (displayName || "nyxie")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .slice(0, 12);

  return (
    <MascotWalkthroughProvider
      userId={userId}
      displayName={displayName}
      enabledModules={enabledModules}
      welcomeTourCompleted={welcomeTourCompleted}
    >
      <div
        data-theme={activeTheme}
        className="obsidian-shell min-h-screen w-full text-[var(--text-primary)]"
      >
      {/* Mobile & Tablet Neo-Brutalist Profile Header (< lg) matching reference mockups */}
      <header className="sticky top-0 z-30 border-b-2 border-[var(--border-ink)] bg-[var(--bg-canvas)] lg:hidden">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2.5 px-3.5 py-2.5 sm:px-5">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/profile"
              aria-label="Open profile"
              className="shrink-0 rounded-full"
            >
              <NeoAvatar
                displayName={displayName}
                avatarUrl={avatarUrl}
                size="md"
              />
            </Link>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <Link
                  href="/dashboard"
                  className="truncate text-sm font-extrabold tracking-tight text-[var(--text-primary)]"
                >
                  {displayName || APP_CONFIG.shortName}
                </Link>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center rounded-full border border-[#111111] bg-[#BAFCA2] px-2 py-0.5 text-[10px] font-bold text-[#111111]">
                  {shortHandle}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-[#111111] bg-[#69D2E7] px-2 py-0.5 text-[10px] font-bold text-[#111111]">
                  <Star className="h-2.5 w-2.5 fill-[#F4D738] text-[#111111]" />
                  {currency} · {activeNavLabel}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/notifications"
              aria-label="Open notification center"
              className="relative inline-flex h-10 w-10 items-center justify-center rounded-full border-2 border-[var(--border-ink)] bg-[var(--surface-card)] text-[var(--text-primary)] shadow-[2px_2px_0_var(--shadow-ink)] hover:bg-[#FDFD96] hover:text-[#111111] transition-colors"
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              {unreadNotifications > 0 ? (
                <span className="absolute -right-1 -top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full border border-[#111111] bg-[#FF6B6B] px-1 text-[10px] font-extrabold text-white tabular-nums">
                  {unreadNotifications}
                </span>
              ) : null}
            </Link>
            <Link
              href="/settings"
              aria-label="Open settings"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#111111] bg-[#87CEEB] text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#69D2E7] transition-colors"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      {/* Mobile More Sheet (< lg) */}
      <BrutalBottomSheet
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Workspace Modules"
      >
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {visibleNav.map((item) => {
            const active = isRouteActive(item.href);
            const toneStyle = PASTEL_TONE_STYLES[item.tone ?? "yellow"];
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setDrawerOpen(false)}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-2xl border-2 border-[#111111] p-3 text-xs font-bold shadow-[2px_2px_0_#111111] transition-transform active:translate-x-[1px] active:translate-y-[1px]",
                  active ? "bg-[#F4D738] text-[#111111]" : toneStyle.bg
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <NavIcon name={item.iconName} className="h-4 w-4" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.href === "/notifications" && unreadNotifications > 0 ? (
                  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full border border-[#111111] bg-[#FF6B6B] px-1 text-[10px] font-extrabold text-white tabular-nums">
                    {unreadNotifications}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </div>
        <div className="mt-3 grid gap-2 border-t-2 border-[#111111]/15 pt-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={launchDashboardTour}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border-2 border-[#111111] bg-[#FDFD96] px-3 text-xs font-extrabold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#F4D738] cursor-pointer"
          >
            <ZoomIn className="h-4 w-4" aria-hidden="true" />
            <span>Interactive Zoom Tour</span>
          </button>
          <Link
            href="/demo"
            onClick={() => setDrawerOpen(false)}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border-2 border-[#111111] bg-[#DAF5F0] px-3 text-xs font-extrabold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#87CEEB]"
          >
            <HelpCircle className="h-4 w-4" aria-hidden="true" />
            <span>Open Full /demo Sandbox</span>
          </Link>
        </div>
      </BrutalBottomSheet>

      {/* Floating Quick-Add Sheet (triggered by + FAB or Desktop Rail +) */}
      <BrutalBottomSheet
        open={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        title="Quick Create"
      >
        <div className="grid gap-2.5 sm:grid-cols-2">
          {QUICK_CREATE_LINKS.map((q) => (
            <Link
              key={q.href}
              href={q.href}
              onClick={() => setQuickAddOpen(false)}
              className="group flex items-center gap-3 rounded-2xl border-2 border-[var(--border-ink)] bg-[var(--surface-card)] p-3 shadow-[2px_2px_0_var(--shadow-ink)] hover:bg-[#FDFD96] hover:text-[#111111] transition-colors"
            >
              <span
                className={cn(
                  "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-2 border-[#111111]",
                  q.tone
                )}
              >
                <Plus className="h-4 w-4 text-[#111111]" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-extrabold text-[var(--text-primary)] group-hover:text-[#111111] truncate">
                  {q.label}
                </span>
                <span className="block text-xs text-[var(--text-secondary)] group-hover:text-[#434343] truncate">
                  {q.hint}
                </span>
              </span>
            </Link>
          ))}
        </div>
      </BrutalBottomSheet>

      {/* Main Neo-Brutalist Frame Container */}
      <div className="mx-auto flex min-h-screen w-full max-w-[1540px] gap-4 px-3 pt-3 pb-[calc(7.5rem+env(safe-area-inset-bottom))] sm:px-5 sm:pt-4 lg:pb-6">
        {/* Main Content Workspace */}
        <main className="min-w-0 flex-1 flex flex-col gap-3.5">
          {/* Desktop Top Profile & Module Strip (>= lg) */}
          <div className="hidden lg:flex items-center justify-between rounded-[20px] border-2 border-[var(--border-ink)] bg-[var(--surface-card)] px-5 py-2.5 shadow-[3px_3px_0_var(--shadow-ink)]">
            <div className="flex items-center gap-3 min-w-0">
              <Link
                href="/dashboard"
                className="flex items-center gap-2.5 text-sm font-extrabold tracking-tight hover:opacity-80 transition-opacity"
              >
                <NyxeMiniBadge className="h-8 w-8 sm:h-8 sm:w-8" />
                <span>{APP_CONFIG.shortName}</span>
              </Link>
              <span className="text-[var(--text-muted)] font-bold">/</span>
              <span className="inline-flex items-center rounded-full border border-[#111111] bg-[#BAFCA2] px-3 py-0.5 text-xs font-bold text-[#111111] truncate">
                {activeNavLabel}
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setQuickAddOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border-2 border-[#111111] bg-[#F4D738] px-3.5 text-xs font-bold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#FFDB58] cursor-pointer brutal-press"
              >
                <Plus className="h-3.5 w-3.5" />
                Quick Add
              </button>
              <button
                type="button"
                onClick={launchDashboardTour}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border-2 border-[#111111] bg-[#FDFD96] px-3 text-xs font-bold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#F4D738] cursor-pointer brutal-press"
              >
                <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Guide
              </button>
              <Link
                href="/notifications"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-card)] px-3.5 text-xs font-bold text-[var(--text-primary)] shadow-[2px_2px_0_var(--shadow-ink)] hover:bg-[#FDFD96] hover:text-[#111111] transition-colors"
              >
                <Bell className="h-3.5 w-3.5" />
                <span>Inbox</span>
                {unreadNotifications > 0 ? (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full border border-[#111111] bg-[#FF6B6B] px-1 text-[10px] font-extrabold text-white tabular-nums">
                    {unreadNotifications}
                  </span>
                ) : null}
              </Link>
              <Link
                href="/profile"
                className="inline-flex items-center gap-2 rounded-full border-2 border-[#111111] bg-[#E3DFF2] pl-1 pr-3 py-0.5 text-xs font-bold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#C4A1FF] transition-colors"
              >
                <NeoAvatar
                  displayName={displayName}
                  avatarUrl={avatarUrl}
                  size="xs"
                  className="shadow-none border"
                />
                <span className="max-w-[120px] truncate">{displayName}</span>
              </Link>
            </div>
          </div>

          <MascotWalkthroughBanner />

          <OfflineSyncBanner userId={userId !== "guest" ? userId : undefined} />

          {/* Main Route Canvas: dashboard and calendar compose their own Neo-Brutalist card sections */}
          {pathname === "/dashboard" || pathname === "/calendar" ? (
            children
          ) : (
            <div className="bento-white-canvas flex-1 rounded-[22px] p-4 sm:p-6 lg:p-7">
              {children}
            </div>
          )}
        </main>

        {/* Optional Desktop Contextual Right Panel */}
        {rightPanel ? (
          <aside className="hidden xl:block w-[348px] shrink-0">
            {rightPanel}
          </aside>
        ) : null}

        {/* Signature Far-Right Neo-Brutalist Yellow Navigation Rail (Desktop >= lg) */}
        <aside
          aria-label="Primary sidebar navigation"
          className="hidden lg:flex w-[68px] shrink-0 flex-col items-center justify-between rounded-[24px] border-2 border-[#111111] bg-[#F4D738] py-3.5 text-[#111111] shadow-[4px_4px_0_#111111] sticky top-4 max-h-[calc(100vh-2rem)]"
        >
          {/* Top Avatar & Quick Add (+) */}
          <div className="flex flex-col items-center gap-2.5">
            <Link
              href="/profile"
              title={`${displayName || "Profile"} — Account & Export`}
              aria-label="Profile"
              className="hover:scale-105 transition-transform rounded-full"
            >
              <NeoAvatar
                displayName={displayName}
                avatarUrl={avatarUrl}
                size="sm"
              />
            </Link>
            <button
              type="button"
              onClick={() => setQuickAddOpen((v) => !v)}
              title="Quick Create"
              aria-label="Quick create menu"
              className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#111111] bg-[#FFFDF7] text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#111111] hover:text-[#F4D738] transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          {/* Middle Primary Route Stack */}
          <nav
            aria-label="Main workspace modules"
            className="flex w-full flex-col items-center gap-1.5 px-2 my-2"
          >
            {railMain.map((item) => {
              const active = isRouteActive(item.href);
              const showUnread =
                item.href === "/notifications" && unreadNotifications > 0;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={item.label}
                  aria-label={item.label}
                  className={cn(
                    "relative flex h-10 w-10 items-center justify-center rounded-xl transition-all",
                    active
                      ? "border-2 border-[#111111] bg-[#111111] text-[#F4D738] shadow-[2px_2px_0_#FFFDF7]"
                      : "text-[#111111]/85 hover:bg-[#FFFDF7] hover:border-2 hover:border-[#111111]"
                  )}
                >
                  <NavIcon name={item.iconName} />
                  {showUnread ? (
                    <span
                      aria-hidden="true"
                      className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border border-[#111111] bg-[#FF6B6B]"
                    />
                  ) : null}
                </Link>
              );
            })}
          </nav>

          {/* Bottom Tools Capsule */}
          <div className="flex flex-col items-center gap-2">
            <div className="flex flex-col items-center gap-1 rounded-[18px] border-2 border-[#111111] bg-[#111111] p-1.5 text-[#FFFDF7] shadow-[2px_2px_0_#FFFDF7]">
              {railDock.map((item) => {
                const active = isRouteActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={item.label}
                    aria-label={item.label}
                    className={cn(
                      "flex h-8 w-8 items-center justify-center rounded-xl transition-colors",
                      active
                        ? "bg-[#F4D738] text-[#111111]"
                        : "text-white/80 hover:bg-white/15 hover:text-white"
                    )}
                  >
                    <NavIcon name={item.iconName} className="h-4 w-4" />
                  </Link>
                );
              })}
            </div>
          </div>
        </aside>
      </div>

      {/* Signature Yellow Circular Floating Action Button (+) on Mobile (< lg) */}
      <button
        type="button"
        onClick={() => setQuickAddOpen(true)}
        aria-label="Quick create item"
        className="fixed right-4 bottom-[calc(6.1rem+env(safe-area-inset-bottom))] z-30 flex h-14 w-14 items-center justify-center rounded-full border-2 border-[#111111] bg-[#F4D738] text-[#111111] shadow-[3px_3px_0_#111111] hover:bg-[#FFDB58] brutal-press cursor-pointer lg:hidden"
      >
        <Plus className="h-7 w-7 stroke-[2.5]" aria-hidden="true" />
      </button>

      {/* Mobile Floating Pill Bottom Navigation Dock with Signature Yellow Highlighter Active Swatch (lg:hidden) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-md items-center justify-around rounded-full border-2 border-[var(--border-ink)] bg-[var(--surface-card)] px-2 py-1.5 text-[var(--text-primary)] shadow-[3px_4px_0_var(--shadow-ink)] lg:hidden"
      >
        {primaryTabs.map((item) => {
          const active = isRouteActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className="relative flex min-h-[46px] min-w-[54px] flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1 text-[11px] font-bold transition-transform active:scale-95"
            >
              {active ? (
                <HighlighterSwatch className="absolute inset-x-0.5 top-[58%] -translate-y-1/2 h-8 w-[calc(100%-4px)] opacity-95" />
              ) : null}
              <NavIcon
                name={item.iconName}
                className={cn(
                  "relative z-10 h-[18px] w-[18px]",
                  active
                    ? "text-[#111111] stroke-[2.3]"
                    : "text-[var(--text-primary)]/75"
                )}
              />
              <span
                className={cn(
                  "relative z-10 truncate max-w-full",
                  active
                    ? "text-[#111111] font-extrabold"
                    : "text-[var(--text-secondary)]"
                )}
              >
                {item.label}
              </span>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="More workspace modules"
          className="relative flex min-h-[46px] min-w-[54px] flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1 text-[11px] font-bold cursor-pointer transition-transform active:scale-95"
        >
          {drawerOpen ? (
            <HighlighterSwatch className="absolute inset-x-0.5 top-1/2 -translate-y-1/2 h-9 w-[calc(100%-4px)] opacity-95" />
          ) : null}
          <LayoutGrid
            className={cn(
              "relative z-10 h-[18px] w-[18px]",
              drawerOpen ? "text-[#111111]" : "text-[var(--text-primary)]/80"
            )}
          />
          <span
            className={cn(
              "relative z-10 truncate",
              drawerOpen ? "text-[#111111] font-extrabold" : "text-[var(--text-secondary)]"
            )}
          >
            More
          </span>
        </button>
      </nav>

      <MascotWalkthroughOverlay />
    </div>
    </MascotWalkthroughProvider>
  );
}
