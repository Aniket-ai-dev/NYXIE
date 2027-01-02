"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Compass,
  Focus,
  Palette,
  Plus,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import {
  searchCommandItems,
  type CommandPaletteSearchItem,
} from "@/lib/command-palette/search";
import type { ModuleKey } from "@/lib/config";
import { NYXIE_QUEUE_UPDATED_EVENT } from "@/lib/constants";
import { localDateTimeToUtcIso } from "@/lib/date";
import { parseMajorToMinor } from "@/lib/money";
import { mutateWithOfflineFallback } from "@/lib/offline/sync-engine";
import { apiMutate } from "@/lib/client/api";
import {
  BrutalBottomSheet,
  Button,
  Input,
  Label,
  Select,
  StatusBanner,
} from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import type { EnabledModulesMap } from "@/types/database";
import { APP_NAV_ITEMS, filterNavByModules } from "./navigation";

export type CommandPaletteTab = "create" | "navigate" | "search";

type CreateKind =
  | "task"
  | "routine"
  | "reminder"
  | "bill"
  | "expense"
  | "habit"
  | "goal"
  | "event"
  | "time_block";

const CREATE_TYPE_META: Array<{
  id: CreateKind;
  label: string;
  moduleKey?: ModuleKey;
}> = [
  { id: "task", label: "Task", moduleKey: "routine" },
  { id: "routine", label: "Routine", moduleKey: "routine" },
  { id: "reminder", label: "Reminder" },
  { id: "bill", label: "Bill", moduleKey: "finance" },
  { id: "expense", label: "Expense", moduleKey: "finance" },
  { id: "habit", label: "Habit", moduleKey: "habits" },
  { id: "goal", label: "Goal", moduleKey: "goals" },
  { id: "event", label: "Event", moduleKey: "routine" },
  { id: "time_block", label: "Time Block", moduleKey: "routine" },
];

export function CommandPaletteModal({
  open,
  initialTab = "create",
  onClose,
  enabledModules,
  currency,
  timezone,
  todayLocal,
  activeTheme,
  onSelectTheme,
}: {
  open: boolean;
  initialTab?: CommandPaletteTab;
  onClose: () => void;
  enabledModules: EnabledModulesMap;
  currency: string;
  timezone: string;
  todayLocal: string;
  activeTheme: "light" | "dark" | "high_contrast";
  onSelectTheme: (theme: "light" | "dark" | "high_contrast") => void;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<CommandPaletteTab>(initialTab);
  const [lastOpen, setLastOpen] = useState(open);
  const [announcement, setAnnouncement] = useState("");

  // Create tab state
  const allowedCreateTypes = useMemo(
    () =>
      CREATE_TYPE_META.filter(
        (c) => !c.moduleKey || enabledModules[c.moduleKey] !== false
      ),
    [enabledModules]
  );
  const [createKind, setCreateKind] = useState<CreateKind>(
    allowedCreateTypes[0]?.id ?? "reminder"
  );
  const [title, setTitle] = useState("");
  const [amountMajor, setAmountMajor] = useState("");
  const [localDate, setLocalDate] = useState(todayLocal);
  const [localTime, setLocalTime] = useState("09:00");
  const [durationMins, setDurationMins] = useState("45");
  const [priority, setPriority] = useState<"low" | "medium" | "high" | "urgent">("medium");
  const [category, setCategory] = useState("General");
  const [submitting, setSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createSuccess, setCreateSuccess] = useState<string | null>(null);

  // Search tab state
  const [searchQuery, setSearchQuery] = useState("");
  const [searchIndex, setSearchIndex] = useState<CommandPaletteSearchItem[]>([]);
  const [loadingIndex, setLoadingIndex] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setTab(initialTab);
      setCreateError(null);
      setCreateSuccess(null);
      setSearchError(null);
      if (initialTab === "search") {
        setLoadingIndex(true);
      }
      setActiveIndex(0);
      setLocalDate(todayLocal);
      if (!allowedCreateTypes.some((t) => t.id === createKind)) {
        setCreateKind(allowedCreateTypes[0]?.id ?? "reminder");
      }
    }
  }

  useEffect(() => {
    if (!open || tab !== "search") return;
    let cancelled = false;
    fetch("/api/command-palette/search-index", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Could not load search index.");
        return (await res.json()) as { items?: CommandPaletteSearchItem[] };
      })
      .then((json) => {
        if (!cancelled) {
          setSearchIndex(json.items ?? []);
          setSearchError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setSearchError(
            err instanceof Error ? err.message : "Search unavailable offline."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingIndex(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, tab]);

  const filteredSearchItems = useMemo(
    () => searchCommandItems(searchIndex, searchQuery, 18),
    [searchIndex, searchQuery]
  );

  const liveAnnouncement =
    open && tab === "search" && !loadingIndex
      ? `${filteredSearchItems.length} search result${filteredSearchItems.length === 1 ? "" : "s"}.`
      : announcement;

  const navRoutes = useMemo(
    () => filterNavByModules(APP_NAV_ITEMS, enabledModules),
    [enabledModules]
  );

  function navigateTo(href: string) {
    onClose();
    router.push(href);
  }

  function openDashboardCustomize() {
    onClose();
    if (window.location.pathname !== "/dashboard") {
      router.push("/dashboard?customize=1");
    } else {
      window.dispatchEvent(new CustomEvent("nyxe:open-dashboard-customize"));
    }
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setCreateError("Please enter a title.");
      return;
    }
    setSubmitting(true);
    setCreateError(null);
    setCreateSuccess(null);

    const idemKey = crypto.randomUUID();
    try {
      let ok = false;
      let queued = false;
      let errMsg: string | undefined;

      if (createKind === "task" || createKind === "event" || createKind === "time_block") {
        const startIso = localDateTimeToUtcIso(localDate, localTime, timezone);
        const mins = Math.max(5, Math.min(720, Number(durationMins) || 45));
        const endIso = new Date(
          new Date(startIso).getTime() + mins * 60_000
        ).toISOString();
        const res = await mutateWithOfflineFallback({
          endpoint: "/api/tasks",
          method: "POST",
          entityType: "task",
          title: cleanTitle,
          idempotencyKey: idemKey,
          payload: {
            title: cleanTitle,
            category:
              createKind === "event"
                ? "Event"
                : createKind === "time_block"
                  ? "Focus Block"
                  : category || "Personal",
            priority,
            status: "todo",
            due_at: startIso,
            start_at: createKind === "task" ? undefined : startIso,
            end_at: createKind === "task" ? undefined : endIso,
            estimated_minutes: mins,
            timezone,
          },
        });
        ok = res.responseOk;
        queued = res.queuedOffline;
        errMsg = res.error;
        if (queued) {
          window.dispatchEvent(new Event(NYXIE_QUEUE_UPDATED_EVENT));
        }
      } else if (createKind === "routine") {
        const res = await apiMutate("/api/routines", {
          method: "POST",
          headers: { "Idempotency-Key": idemKey },
          body: {
            title: cleanTitle,
            start_time_local: localTime,
            rrule_text: "FREQ=DAILY;INTERVAL=1",
            timezone,
          },
        });
        ok = res.ok;
        errMsg = res.error;
      } else if (createKind === "reminder") {
        const remindIso = localDateTimeToUtcIso(localDate, localTime, timezone);
        const res = await apiMutate("/api/reminders", {
          method: "POST",
          headers: { "Idempotency-Key": idemKey },
          body: {
            title: cleanTitle,
            category: "task",
            remind_at: remindIso,
            timezone,
          },
        });
        ok = res.ok;
        errMsg = res.error;
      } else if (createKind === "expense" || createKind === "bill") {
        const amountMinor = parseMajorToMinor(amountMajor || "0", currency);
        const occurredIso = localDateTimeToUtcIso(localDate, localTime, timezone);
        const res = await mutateWithOfflineFallback({
          endpoint: "/api/finance/transactions",
          method: "POST",
          entityType: "transaction",
          title: cleanTitle,
          idempotencyKey: idemKey,
          payload: {
            type: "expense",
            status: createKind === "bill" ? "planned" : "actual",
            amount_minor: amountMinor,
            currency,
            category_name: createKind === "bill" ? "Bills" : category || "General",
            payment_method: "upi",
            merchant_or_title: cleanTitle,
            notes: "",
            source_module: "manual",
            occurred_at: occurredIso,
          },
        });
        ok = res.responseOk;
        queued = res.queuedOffline;
        errMsg = res.error;
        if (queued) {
          window.dispatchEvent(new Event(NYXIE_QUEUE_UPDATED_EVENT));
        }
      } else if (createKind === "habit") {
        const res = await apiMutate("/api/habits", {
          method: "POST",
          headers: { "Idempotency-Key": idemKey },
          body: {
            title: cleanTitle,
            tracking_type: "boolean",
            target_value: 1,
            unit_label: "session",
            rrule_text: "FREQ=DAILY;INTERVAL=1",
            timezone,
          },
        });
        ok = res.ok;
        errMsg = res.error;
      } else if (createKind === "goal") {
        const res = await apiMutate("/api/goals", {
          method: "POST",
          headers: { "Idempotency-Key": idemKey },
          body: {
            title: cleanTitle,
            category: "personal",
            target_value: 100,
            current_value: 0,
            unit_label: "%",
          },
        });
        ok = res.ok;
        errMsg = res.error;
      }

      if (!ok && !queued) {
        setCreateError(errMsg ?? "Could not create item.");
        return;
      }

      const label =
        CREATE_TYPE_META.find((t) => t.id === createKind)?.label ?? "Item";
      const msg = queued
        ? `${label} "${cleanTitle}" queued offline and will sync automatically.`
        : `${label} "${cleanTitle}" created.`;
      setCreateSuccess(msg);
      setAnnouncement(msg);
      setTitle("");
      setAmountMajor("");
      router.refresh();
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : "Could not create item."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <BrutalBottomSheet
      open={open}
      onClose={onClose}
      title="Command Palette (Ctrl+K)"
    >
      <div className="space-y-4">
        <div className="sr-only" aria-live="polite" role="status">
          {liveAnnouncement}
        </div>

        {/* 3-Tab Switcher */}
        <div
          role="tablist"
          aria-label="Command palette mode"
          className="grid grid-cols-3 gap-1.5 rounded-2xl border-2 border-[var(--border-ink)] bg-[var(--surface-elevated)] p-1"
        >
          {(
            [
              { id: "create", label: "Create", icon: Plus },
              { id: "navigate", label: "Navigate", icon: Compass },
              { id: "search", label: "Search", icon: Search },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const selected = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => {
                  if (item.id === "search" && tab !== "search") {
                    setLoadingIndex(true);
                    setSearchError(null);
                  }
                  setTab(item.id);
                }}
                className={cn(
                  "flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold transition-colors cursor-pointer",
                  selected
                    ? "border-2 border-[#111111] bg-[#F4D738] text-[#111111] shadow-[1px_1px_0_#111111]"
                    : "text-[var(--text-primary)] hover:bg-[var(--surface-card)]"
                )}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab 1: Create (9 dynamic real creation flows) */}
        {tab === "create" ? (
          <form onSubmit={handleCreateSubmit} className="space-y-3">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Item type">
              {allowedCreateTypes.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={createKind === item.id}
                  onClick={() => {
                    setCreateKind(item.id);
                    setCreateError(null);
                    setCreateSuccess(null);
                  }}
                  className={cn(
                    "min-h-[32px] rounded-full border-[1.5px] px-2.5 text-[11px] font-bold cursor-pointer",
                    createKind === item.id
                      ? "border-[#111111] bg-[#111111] text-[#F4D738]"
                      : "border-[var(--border-ink)] bg-[var(--surface-elevated)] text-[var(--text-primary)] hover:bg-[#FDFD96] hover:text-[#111111]"
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {createError ? <StatusBanner tone="error" message={createError} /> : null}
            {createSuccess ? <StatusBanner tone="success" message={createSuccess} /> : null}

            <div>
              <Label htmlFor="cp-title">Title</Label>
              <Input
                id="cp-title"
                required
                placeholder={`New ${CREATE_TYPE_META.find((t) => t.id === createKind)?.label ?? "item"} title...`}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            {createKind === "expense" || createKind === "bill" ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="cp-amount">Amount ({currency})</Label>
                  <Input
                    id="cp-amount"
                    inputMode="decimal"
                    required
                    placeholder="250.00"
                    value={amountMajor}
                    onChange={(e) => setAmountMajor(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="cp-date">Date ({tzShort(timezone)})</Label>
                  <Input
                    id="cp-date"
                    type="date"
                    value={localDate}
                    onChange={(e) => setLocalDate(e.target.value)}
                  />
                </div>
              </div>
            ) : null}

            {createKind === "task" ||
            createKind === "event" ||
            createKind === "time_block" ||
            createKind === "reminder" ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="cp-when-date">Date</Label>
                  <Input
                    id="cp-when-date"
                    type="date"
                    value={localDate}
                    onChange={(e) => setLocalDate(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="cp-when-time">Time</Label>
                  <Input
                    id="cp-when-time"
                    type="time"
                    value={localTime}
                    onChange={(e) => setLocalTime(e.target.value)}
                  />
                </div>
              </div>
            ) : null}

            {createKind === "routine" ? (
              <div>
                <Label htmlFor="cp-routine-time">Start Time (Daily)</Label>
                <Input
                  id="cp-routine-time"
                  type="time"
                  value={localTime}
                  onChange={(e) => setLocalTime(e.target.value)}
                />
              </div>
            ) : null}

            {createKind === "task" ||
            createKind === "event" ||
            createKind === "time_block" ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="cp-priority">Priority</Label>
                  <Select
                    id="cp-priority"
                    value={priority}
                    onChange={(e) =>
                      setPriority(
                        e.target.value as "low" | "medium" | "high" | "urgent"
                      )
                    }
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="cp-duration">Duration (mins)</Label>
                  <Input
                    id="cp-duration"
                    type="number"
                    min={5}
                    max={720}
                    value={durationMins}
                    onChange={(e) => setDurationMins(e.target.value)}
                  />
                </div>
              </div>
            ) : null}

            {createKind === "task" || createKind === "expense" ? (
              <div>
                <Label htmlFor="cp-category">Category</Label>
                <Input
                  id="cp-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                />
              </div>
            ) : null}

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="ghost" size="sm" onClick={onClose}>
                Close
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={submitting}>
                {submitting
                  ? "Saving..."
                  : `Create ${CREATE_TYPE_META.find((t) => t.id === createKind)?.label ?? "Item"}`}
              </Button>
            </div>
          </form>
        ) : null}

        {/* Tab 2: Navigate & Quick Actions */}
        {tab === "navigate" ? (
          <div className="space-y-4">
            <div>
              <p className="mb-2 text-[11px] font-extrabold uppercase tracking-wide text-[var(--text-muted)]">
                Quick Actions
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => navigateTo("/dashboard?focus=1")}
                  className="flex min-h-[42px] items-center gap-2 rounded-xl border-2 border-[var(--border-ink)] bg-[#FDFD96] px-3 text-xs font-extrabold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#F4D738] cursor-pointer"
                >
                  <Focus className="h-4 w-4" aria-hidden="true" />
                  <span>Enter Focus Mode</span>
                </button>
                <button
                  type="button"
                  onClick={openDashboardCustomize}
                  className="flex min-h-[42px] items-center gap-2 rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-elevated)] px-3 text-xs font-extrabold text-[var(--text-primary)] shadow-[2px_2px_0_var(--shadow-ink)] hover:bg-[#C4A1FF] hover:text-[#111111] cursor-pointer"
                >
                  <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                  <span>Customize Dashboard</span>
                </button>
              </div>
            </div>

            <div>
              <p className="mb-2 flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wide text-[var(--text-muted)]">
                <Palette className="h-3.5 w-3.5" aria-hidden="true" /> Theme
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "light", label: "Cream Light" },
                    { id: "dark", label: "Dark" },
                    { id: "high_contrast", label: "High Contrast" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={activeTheme === t.id}
                    onClick={() => {
                      onSelectTheme(t.id);
                      setAnnouncement(`Theme switched to ${t.label}.`);
                    }}
                    className={cn(
                      "min-h-[38px] rounded-xl border-2 px-2 text-xs font-bold cursor-pointer",
                      activeTheme === t.id
                        ? "border-[#111111] bg-[#111111] text-[#F4D738]"
                        : "border-[var(--border-ink)] bg-[var(--surface-elevated)] text-[var(--text-primary)] hover:bg-[#FDFD96] hover:text-[#111111]"
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-[11px] font-extrabold uppercase tracking-wide text-[var(--text-muted)]">
                Workspace Routes
              </p>
              <div className="grid grid-cols-2 gap-2">
                {navRoutes.map((route) => (
                  <button
                    key={route.href}
                    type="button"
                    onClick={() => navigateTo(route.href)}
                    className="flex min-h-[38px] items-center justify-between gap-2 rounded-xl border border-[var(--border-ink)] bg-[var(--surface-card)] px-3 text-xs font-bold text-[var(--text-primary)] hover:bg-[#FDFD96] hover:text-[#111111] cursor-pointer"
                  >
                    <span className="truncate">{route.label}</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        {/* Tab 3: Privacy-Scoped Fuzzy Search */}
        {tab === "search" ? (
          <div className="space-y-3">
            <div>
              <Label htmlFor="cp-search">
                Search tasks, habits, goals, routines, reminders, budgets
              </Label>
              <Input
                ref={searchInputRef}
                id="cp-search"
                autoFocus
                placeholder="Type to fuzzy search (excludes sensitive notes & letters)..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setActiveIndex((i) =>
                      Math.min(filteredSearchItems.length - 1, i + 1)
                    );
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setActiveIndex((i) => Math.max(0, i - 1));
                  } else if (e.key === "Enter" && filteredSearchItems[activeIndex]) {
                    e.preventDefault();
                    navigateTo(filteredSearchItems[activeIndex]!.href);
                  }
                }}
              />
            </div>

            {searchError ? <StatusBanner tone="error" message={searchError} /> : null}
            {loadingIndex ? (
              <p className="text-xs font-semibold text-[var(--text-muted)]">
                Loading search index...
              </p>
            ) : filteredSearchItems.length > 0 ? (
              <ul className="max-h-64 space-y-1.5 overflow-y-auto" role="listbox" aria-label="Search results">
                {filteredSearchItems.map((item, idx) => (
                  <li key={item.id} role="option" aria-selected={idx === activeIndex}>
                    <button
                      type="button"
                      onClick={() => navigateTo(item.href)}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs cursor-pointer",
                        idx === activeIndex
                          ? "border-[#111111] bg-[#FDFD96] text-[#111111]"
                          : "border-[var(--border-subtle)] bg-[var(--surface-elevated)] text-[var(--text-primary)] hover:bg-[#FDFD96] hover:text-[#111111]"
                      )}
                    >
                      <span className="min-w-0">
                        <span className="block font-extrabold truncate">{item.title}</span>
                        {item.subtitle ? (
                          <span className="block text-[11px] opacity-80 truncate">
                            {item.subtitle}
                          </span>
                        ) : null}
                      </span>
                      <span className="shrink-0 rounded-full border border-[#111111] bg-[#FFFDF7] px-2 py-0.5 text-[10px] font-bold text-[#111111]">
                        {item.badge}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs font-semibold text-[var(--text-muted)]">
                No matching items. Tip: Transaction history search stays inside{" "}
                <button
                  type="button"
                  onClick={() => navigateTo("/finance/transactions")}
                  className="underline font-extrabold cursor-pointer"
                >
                  Finance → Transactions
                </button>
                .
              </p>
            )}
          </div>
        ) : null}
      </div>
    </BrutalBottomSheet>
  );
}

function tzShort(timezone: string): string {
  return timezone.split("/").pop()?.replaceAll("_", " ") || timezone;
}
