"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  BellPlus,
  Calendar as CalendarIcon,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  MoreHorizontal,
  Plus,
  Search,
  Share2,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import {
  Badge,
  BrutalBottomSheet,
  Button,
  Input,
  Label,
  PASTEL_TONE_STYLES,
  SegmentedControl,
  StripedProgressBar,
  type PastelTone,
} from "@/components/ui/primitives";
import { apiMutate } from "@/lib/client/api";
import { localDateTimeToUtcIso } from "@/lib/date";
import { cn } from "@/lib/utils";
import type { TaskChecklistItem, TaskColorTag } from "@/modules/routine/types";
import type { TimelineItem, TimelineItemKind } from "./types";

type ViewMode = "card" | "block" | "table";
type RangeMode = "week" | "month";

const SWATCH_COLORS: Array<{ value: TaskColorTag; hex: string; label: string }> = [
  { value: "yellow", hex: "#F4D738", label: "Yellow" },
  { value: "blue", hex: "#87CEEB", label: "Blue" },
  { value: "lavender", hex: "#C4A1FF", label: "Lavender" },
  { value: "pink", hex: "#FFB2EF", label: "Pink" },
  { value: "mint", hex: "#BAFCA2", label: "Mint" },
  { value: "salmon", hex: "#FF7A5C", label: "Salmon" },
];

const KIND_TABS: Array<{ key: TimelineItemKind | "all"; label: string }> = [
  { key: "all", label: "ALL" },
  { key: "task", label: "TASKS" },
  { key: "routine", label: "ROUTINES" },
  { key: "bill", label: "BILLS" },
  { key: "reminder", label: "REMINDERS" },
];

function addDaysToIsoDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function getWeekdayShort(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][dt.getUTCDay()] ?? "Day";
}

function formatMonthTitle(dateStr: string): string {
  const [y, m] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, 1));
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

export function TimelineCanvas({
  timezone,
  displayName,
  todayLocal,
  initialRange = "week",
  selectedDayProp,
  onSelectDayProp,
  items,
  archivedCount = 0,
  completedCount = 0,
  showGreetingChip = false,
  greetingText,
}: {
  timezone: string;
  displayName: string;
  todayLocal: string;
  initialRange?: RangeMode;
  selectedDayProp?: string;
  onSelectDayProp?: (day: string) => void;
  items: TimelineItem[];
  archivedCount?: number;
  completedCount?: number;
  showGreetingChip?: boolean;
  greetingText?: string;
}) {
  const router = useRouter();
  const [viewMode, setViewMode] = useState<ViewMode>("card");
  const [rangeMode, setRangeMode] = useState<RangeMode>(initialRange);
  const [simpleCard, setSimpleCard] = useState(false);
  const [anchorDateState, setAnchorDateState] = useState(todayLocal);
  const [selectedDayState, setSelectedDayState] = useState(todayLocal);
  const [searchQuery, setSearchQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<TimelineItemKind | "all">("all");
  const [colorFilter, setColorFilter] = useState<PastelTone | "all">("all");
  const [statusScope, setStatusScope] = useState<"active" | "archived" | "completed">(
    "active"
  );
  const [activeActionItem, setActiveActionItem] = useState<TimelineItem | null>(
    null
  );
  const [quickTaskOpen, setQuickTaskOpen] = useState(false);
  const [showSettingsBar, setShowSettingsBar] = useState(false);

  const selectedDay = selectedDayProp ?? selectedDayState;
  const setSelectedDay = (next: string) => {
    setSelectedDayState(next);
    setAnchorDateState(next);
    onSelectDayProp?.(next);
  };
  const anchorDate = selectedDayProp ?? anchorDateState;

  // Quick-add form state
  const [newTitle, setNewTitle] = useState("");
  const [newDate, setNewDate] = useState(todayLocal);
  const [newTime, setNewTime] = useState("10:00");
  const [newMins, setNewMins] = useState("60");
  const [newColor, setNewColor] = useState<TaskColorTag>("lavender");
  const [newSaving, setNewSaving] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const weekDays = useMemo(() => {
    return Array.from({ length: 5 }, (_, idx) => addDaysToIsoDate(anchorDate, idx - 1));
  }, [anchorDate]);

  const monthMeta = useMemo(() => {
    const ym = anchorDate.slice(0, 7);
    const [year, month] = ym.split("-").map(Number);
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    const dayList = Array.from({ length: daysInMonth }, (_, i) => {
      return `${ym}-${String(i + 1).padStart(2, "0")}`;
    });
    return { ym, daysInMonth, firstWeekday, dayList };
  }, [anchorDate]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (statusScope === "archived") {
        if (item.status !== "archived") return false;
      } else if (statusScope === "completed") {
        if (item.status !== "completed") return false;
      } else {
        if (item.status === "archived") return false;
      }
      if (kindFilter !== "all" && item.kind !== kindFilter) return false;
      if (colorFilter !== "all" && item.colorTone !== colorFilter) return false;
      if (q) {
        return (
          item.title.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          (item.subtitle ?? "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [items, statusScope, kindFilter, colorFilter, searchQuery]);

  const itemsByDate = useMemo(() => {
    const map = new Map<string, TimelineItem[]>();
    for (const item of filteredItems) {
      const list = map.get(item.localDate) ?? [];
      list.push(item);
      map.set(item.localDate, list);
    }
    for (const [k, list] of map.entries()) {
      list.sort((a, b) => a.startTime.localeCompare(b.startTime));
      map.set(k, list);
    }
    return map;
  }, [filteredItems]);

  async function handleTaskStatus(
    item: TimelineItem,
    nextStatus: "completed" | "todo" | "archived"
  ) {
    setActiveActionItem(null);
    setErrorMsg(null);
    if (item.kind !== "task") return;
    const res = await apiMutate(`/api/tasks/${item.sourceId}`, {
      method: "PATCH",
      body: { status: nextStatus },
    });
    if (!res.ok) {
      setErrorMsg(res.error ?? "Could not update task.");
      return;
    }
    router.refresh();
  }

  async function handleDeleteTask(item: TimelineItem) {
    setActiveActionItem(null);
    setErrorMsg(null);
    if (item.kind !== "task") return;
    const res = await apiMutate(`/api/tasks/${item.sourceId}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      setErrorMsg(res.error ?? "Could not delete task.");
      return;
    }
    router.refresh();
  }

  async function handleSetReminder(item: TimelineItem) {
    setActiveActionItem(null);
    setErrorMsg(null);
    const remindAt = localDateTimeToUtcIso(
      item.localDate,
      item.startTime || "09:00",
      timezone
    );
    const res = await apiMutate("/api/reminders", {
      method: "POST",
      headers: { "Idempotency-Key": crypto.randomUUID() },
      body: {
        title: `Reminder: ${item.title}`,
        notes: "",
        category: item.kind === "bill" ? "bill" : "task",
        remind_at: remindAt,
        timezone,
      },
    });
    if (!res.ok) {
      setErrorMsg(res.error ?? "Could not schedule reminder.");
      return;
    }
    setFeedbackMsg(`Reminder scheduled for ${item.title}.`);
    router.refresh();
  }

  async function handleChecklistToggle(
    item: TimelineItem,
    step: TaskChecklistItem
  ) {
    if (item.kind !== "task" || !item.checklist) return;
    setErrorMsg(null);
    const nextChecklist = item.checklist.map((c) =>
      c.id === step.id ? { ...c, done: !c.done } : c
    );
    const res = await apiMutate(`/api/tasks/${item.sourceId}`, {
      method: "PATCH",
      body: { checklist: nextChecklist },
    });
    if (!res.ok) {
      setErrorMsg(res.error ?? "Could not update checklist.");
      return;
    }
    router.refresh();
  }

  async function handleQuickCreateTask(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim() || newSaving) return;
    setNewSaving(true);
    setErrorMsg(null);
    try {
      const dueAtUtc = localDateTimeToUtcIso(newDate, newTime || "10:00", timezone);
      const res = await apiMutate("/api/tasks", {
        method: "POST",
        headers: { "Idempotency-Key": crypto.randomUUID() },
        body: {
          title: newTitle.trim(),
          notes: "",
          category: "Personal",
          priority: "medium",
          status: "todo",
          due_at: dueAtUtc,
          estimated_minutes: Number(newMins) || 45,
          timezone,
          color_tag: newColor,
        },
      });
      if (!res.ok) {
        setErrorMsg(res.error ?? "Could not create task.");
        return;
      }
      setNewTitle("");
      setQuickTaskOpen(false);
      setFeedbackMsg("Task added to timeline.");
      router.refresh();
    } finally {
      setNewSaving(false);
    }
  }

  const timeLabels = ["08:00", "10:00", "12:00", "14:00", "16:00", "18:00", "20:00"];
  const visibleMobileItems = itemsByDate.get(selectedDay) ?? [];

  return (
    <div className="flex flex-col overflow-hidden rounded-[22px] border-2 border-[var(--border-ink)] bg-[var(--surface-card)] shadow-[4px_4px_0_var(--shadow-ink)]">
      <div className="p-4 sm:p-6">
        {/* Top Neo-Brutalist Toolbar */}
        <div className="flex flex-col gap-3.5 border-b-2 border-[var(--border-ink)] pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {/* Left: Month & Navigation */}
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight whitespace-nowrap">
                {formatMonthTitle(anchorDate)}
              </h2>
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Previous period"
                  onClick={() =>
                    setSelectedDay(
                      addDaysToIsoDate(anchorDate, rangeMode === "month" ? -28 : -5)
                    )
                  }
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-[2px_2px_0_var(--shadow-ink)] hover:bg-[#FDFD96] hover:text-[#111111] cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4 stroke-[2.5]" />
                </button>
                <button
                  type="button"
                  aria-label="Next period"
                  onClick={() =>
                    setSelectedDay(
                      addDaysToIsoDate(anchorDate, rangeMode === "month" ? 28 : 5)
                    )
                  }
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-[2px_2px_0_var(--shadow-ink)] hover:bg-[#FDFD96] hover:text-[#111111] cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4 stroke-[2.5]" />
                </button>
              </div>
            </div>

            {/* Center: Segmented View Switcher */}
            <div className="flex flex-wrap items-center gap-2">
              <SegmentedControl
                ariaLabel="Timeline view mode"
                value={viewMode}
                onChange={setViewMode}
                options={[
                  { value: "card", label: "Card" },
                  { value: "block", label: "Block" },
                  { value: "table", label: "Table" },
                ]}
              />
              <button
                type="button"
                onClick={() => setSimpleCard((v) => !v)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-elevated)] px-2.5 text-xs font-bold text-[var(--text-primary)] hover:bg-[#FDFD96] hover:text-[#111111] cursor-pointer"
              >
                <span
                  className={cn(
                    "h-2.5 w-2.5 rounded-full border border-[#111111]",
                    simpleCard ? "bg-[#69D2E7]" : "bg-[#BAFCA2]"
                  )}
                />
                Simple
              </button>
            </div>

            {/* Right: Show Range, Quick Add, Export */}
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
              <div className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-elevated)] px-3 py-1 text-xs font-bold text-[var(--text-primary)]">
                <span className="text-[var(--text-secondary)]">Show:</span>
                <select
                  aria-label="Timeline range"
                  value={rangeMode}
                  onChange={(e) => setRangeMode(e.target.value as RangeMode)}
                  className="bg-transparent font-extrabold text-[var(--text-primary)] focus:outline-none cursor-pointer"
                >
                  <option value="week">1 Week</option>
                  <option value="month">Month</option>
                </select>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setNewDate(selectedDay);
                    setQuickTaskOpen((v) => !v);
                  }}
                >
                  <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                  Quick Add
                </Button>
                <Link
                  href="/api/export"
                  download
                  title="Export JSON backup"
                  className="hidden sm:inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border-2 border-[#111111] bg-[#87CEEB] px-3 text-xs font-bold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#69D2E7]"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  Export
                </Link>
              </div>
            </div>
          </div>

          {/* Search + Yellow + Pill matching Image 2 right / Image 3 left */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-1 items-center gap-2 min-w-[220px]">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                <Input
                  aria-label="Search timeline items"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by Name, Category or Routine..."
                  className="pl-10"
                />
              </div>
              <button
                type="button"
                aria-label="Add quick task"
                onClick={() => {
                  setNewDate(selectedDay);
                  setQuickTaskOpen((v) => !v);
                }}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-[#111111] bg-[#F4D738] text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#FFDB58] brutal-press cursor-pointer"
              >
                <Plus className="h-5 w-5 stroke-[2.5]" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {showGreetingChip && greetingText ? (
                <span className="hidden md:inline-flex items-center rounded-full border border-[#111111] bg-[#FDFD96] px-3 py-1 font-bold text-[#111111]">
                  {greetingText}, {displayName.split(" ")[0] || "Friend"}
                </span>
              ) : null}
              <span className="inline-flex items-center gap-1 font-semibold text-[var(--text-secondary)]">
                <Clock className="h-3.5 w-3.5" />
                {timezone}
              </span>
              <button
                type="button"
                onClick={() => setSelectedDay(todayLocal)}
                className="min-h-[34px] rounded-full border-[1.5px] border-[#111111] bg-[#BAFCA2] px-3 py-1 font-extrabold text-[#111111] hover:bg-[#90EE90] cursor-pointer"
              >
                Today
              </button>
            </div>
          </div>

          {/* Horizontal Uppercase Sub-Tabs matching Image 3 left */}
          <div className="-mx-1 flex items-center gap-1 overflow-x-auto px-1 pt-1 no-scrollbar">
            {KIND_TABS.map((t) => {
              const active = kindFilter === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setKindFilter(t.key)}
                  className={cn(
                    "min-h-[38px] shrink-0 border-b-[3px] px-3 py-1.5 text-xs font-extrabold tracking-wider transition-colors cursor-pointer",
                    active
                      ? "border-[var(--border-ink)] text-[#111111] bg-[#FDFD96] rounded-t-lg"
                      : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  )}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          {errorMsg ? (
            <div
              role="alert"
              className="flex items-center justify-between rounded-xl border-2 border-[#111111] bg-[#FFC0CB] px-3.5 py-2 text-xs font-bold text-[#111111] shadow-[2px_2px_0_#111111]"
            >
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                aria-label="Dismiss error"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-black/10 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : null}

          {feedbackMsg ? (
            <div className="flex items-center justify-between rounded-xl border-2 border-[#111111] bg-[#BAFCA2] px-3.5 py-2 text-xs font-bold text-[#111111] shadow-[2px_2px_0_#111111]">
              <span>{feedbackMsg}</span>
              <button
                type="button"
                onClick={() => setFeedbackMsg(null)}
                aria-label="Dismiss notification"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg hover:bg-black/10 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : null}

          {/* Quick-Add Inline Task Creator */}
          {quickTaskOpen ? (
            <form
              onSubmit={handleQuickCreateTask}
              className="rounded-[18px] border-2 border-[var(--border-ink)] bg-[var(--surface-elevated)] p-4 shadow-[3px_3px_0_var(--shadow-ink)] space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wider text-[var(--text-primary)]">
                  Schedule Quick Task
                </span>
                <button
                  type="button"
                  onClick={() => setQuickTaskOpen(false)}
                  aria-label="Close quick task form"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-ink)] bg-[var(--surface-card)] text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="sm:col-span-2">
                  <Label htmlFor="quick-task-title">Title</Label>
                  <Input
                    id="quick-task-title"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g. Sprint Review / Grocery Run"
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="quick-task-date">Date</Label>
                  <Input
                    id="quick-task-date"
                    type="date"
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="quick-task-time">Time &amp; Mins</Label>
                  <div className="flex gap-1.5">
                    <Input
                      id="quick-task-time"
                      type="time"
                      value={newTime}
                      onChange={(e) => setNewTime(e.target.value)}
                    />
                    <Input
                      aria-label="Estimated minutes"
                      type="number"
                      min={15}
                      max={480}
                      value={newMins}
                      onChange={(e) => setNewMins(e.target.value)}
                      className="w-20"
                    />
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-bold text-[var(--text-primary)] mr-1">
                    Color:
                  </span>
                  {SWATCH_COLORS.map((sw) => (
                    <button
                      key={sw.value}
                      type="button"
                      aria-label={`Color ${sw.label}`}
                      onClick={() => setNewColor(sw.value)}
                      className={cn(
                        "inline-flex h-8 w-8 items-center justify-center rounded-full border-2 cursor-pointer transition-transform",
                        newColor === sw.value
                          ? "border-[#111111] bg-white scale-110 shadow-[2px_2px_0_#111111]"
                          : "border-transparent hover:border-[#111111]/40"
                      )}
                    >
                      <span
                        style={{ backgroundColor: sw.hex }}
                        className="h-5 w-5 rounded-full border border-[#111111]"
                      />
                    </button>
                  ))}
                </div>
                <Button type="submit" size="sm" disabled={newSaving}>
                  {newSaving ? "Saving..." : "Add to Timeline"}
                </Button>
              </div>
            </form>
          ) : null}
        </div>

        {/* BODY VIEW: Month Calendar Grid vs Week Timeline vs Block vs Table */}
        {rangeMode === "month" ? (
          <div className="pt-4 space-y-5">
            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-extrabold uppercase tracking-wider text-[var(--text-muted)]">
              <span>Sun</span>
              <span>Mon</span>
              <span>Tue</span>
              <span>Wed</span>
              <span>Thu</span>
              <span>Fri</span>
              <span>Sat</span>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {Array.from({ length: monthMeta.firstWeekday }).map((_, i) => (
                <div key={`pad-${i}`} className="h-14 sm:h-16 rounded-xl" />
              ))}
              {monthMeta.dayList.map((dateStr) => {
                const dayItems = itemsByDate.get(dateStr) ?? [];
                const active = selectedDay === dateStr;
                const isToday = dateStr === todayLocal;
                return (
                  <button
                    key={dateStr}
                    type="button"
                    onClick={() => setSelectedDay(dateStr)}
                    className={cn(
                      "flex h-14 sm:h-16 flex-col items-center justify-between rounded-xl border-2 p-1.5 text-xs transition-all cursor-pointer",
                      active
                        ? "border-[#111111] bg-[#FF6B6B] text-white shadow-[2px_2px_0_#111111]"
                        : isToday
                          ? "border-[#111111] bg-[#FDFD96] text-[#111111]"
                          : "border-[var(--border-subtle)] bg-[var(--surface-card)] hover:border-[var(--border-ink)]"
                    )}
                  >
                    <span className="font-extrabold tabular-nums">
                      {Number(dateStr.slice(8))}
                    </span>
                    {dayItems.length > 0 ? (
                      <div className="flex items-center gap-0.5">
                        {dayItems.slice(0, 3).map((it) => (
                          <span
                            key={it.id}
                            className={cn(
                              "h-2 w-2 rounded-full border border-[#111111]",
                              PASTEL_TONE_STYLES[it.colorTone].dot
                            )}
                          />
                        ))}
                      </div>
                    ) : (
                      <span className="h-2" />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="border-t-2 border-[var(--border-ink)] pt-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-extrabold">
                  Agenda · {selectedDay}
                </h3>
                <Badge tone="lemon">{visibleMobileItems.length} item(s)</Badge>
              </div>
              {visibleMobileItems.length ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {visibleMobileItems.map((item) => (
                    <TimelinePastelCard
                      key={item.id}
                      item={item}
                      simpleCard={simpleCard}
                      onOpenMenu={() => setActiveActionItem(item)}
                      onToggleChecklist={handleChecklistToggle}
                      onStatusChange={handleTaskStatus}
                    />
                  ))}
                </div>
              ) : (
                <p className="rounded-xl border-2 border-dashed border-[var(--border-subtle)] bg-[var(--bg-cream)] p-4 text-sm font-medium text-[var(--text-secondary)]">
                  Clear schedule on {selectedDay}. Use Quick Add to plan something.
                </p>
              )}
            </div>
          </div>
        ) : viewMode === "table" ? (
          <div className="pt-4">
            {filteredItems.length ? (
              <>
                {/* Mobile Divider Cards (< sm) matching Image 2 right */}
                <ul className="divide-y-2 divide-[var(--border-subtle)] sm:hidden">
                  {filteredItems.slice(0, 20).map((item) => (
                    <li key={item.id} className="py-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span
                            className={cn(
                              "mt-1 h-3.5 w-3.5 rounded-full border border-[#111111] shrink-0",
                              PASTEL_TONE_STYLES[item.colorTone].dot
                            )}
                          />
                          <div className="min-w-0">
                            <Link
                              href={item.href}
                              className="block font-bold text-sm hover:underline truncate"
                            >
                              {item.title}
                            </Link>
                            <p className="text-xs text-[var(--text-muted)] tabular-nums">
                              {item.localDate} · {item.startTime} · {item.kind}
                            </p>
                          </div>
                        </div>
                        <Badge
                          tone={
                            item.status === "completed"
                              ? "mint"
                              : item.priority === "urgent"
                                ? "salmon"
                                : "neutral"
                          }
                        >
                          {item.status}
                        </Badge>
                      </div>
                      <div className="flex gap-2">
                        {item.kind === "task" ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="primary"
                            className="flex-1"
                            onClick={() =>
                              handleTaskStatus(
                                item,
                                item.status === "completed" ? "todo" : "completed"
                              )
                            }
                          >
                            {item.status === "completed" ? "Reopen" : "Complete"}
                          </Button>
                        ) : null}
                        <Link
                          href={item.href}
                          className="inline-flex min-h-[38px] flex-1 items-center justify-center rounded-xl border-2 border-[#111111] bg-[#87CEEB] px-3 text-xs font-bold text-[#111111] shadow-[2px_2px_0_#111111]"
                        >
                          Open
                        </Link>
                      </div>
                    </li>
                  ))}
                </ul>

                {/* Desktop & Tablet Table (sm+) */}
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b-2 border-[var(--border-ink)] text-[11px] font-extrabold uppercase tracking-wider text-[var(--text-muted)]">
                        <th className="py-2.5 pr-3">When</th>
                        <th className="py-2.5 pr-3">Item</th>
                        <th className="py-2.5 pr-3">Module</th>
                        <th className="py-2.5 pr-3">Status</th>
                        <th className="py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {filteredItems.slice(0, 20).map((item) => (
                        <tr key={item.id} className="hover:bg-[var(--bg-cream)]/50">
                          <td className="py-3 pr-3 whitespace-nowrap text-xs font-semibold tabular-nums text-[var(--text-secondary)]">
                            {item.localDate} · {item.startTime}
                          </td>
                          <td className="py-3 pr-3 font-bold">
                            <div className="flex items-center gap-2">
                              <span
                                className={cn(
                                  "h-3 w-3 rounded-full border border-[#111111] shrink-0",
                                  PASTEL_TONE_STYLES[item.colorTone].dot
                                )}
                              />
                              <Link href={item.href} className="hover:underline">
                                {item.title}
                              </Link>
                            </div>
                          </td>
                          <td className="py-3 pr-3">
                            <Badge tone="neutral">{item.kind}</Badge>
                          </td>
                          <td className="py-3 pr-3">
                            <Badge
                              tone={
                                item.status === "completed"
                                  ? "mint"
                                  : item.priority === "urgent"
                                    ? "salmon"
                                    : "neutral"
                              }
                            >
                              {item.status}
                            </Badge>
                          </td>
                          <td className="py-3 text-right whitespace-nowrap">
                            {item.kind === "task" ? (
                              <button
                                type="button"
                                onClick={() =>
                                  handleTaskStatus(
                                    item,
                                    item.status === "completed" ? "todo" : "completed"
                                  )
                                }
                                className="mr-2 rounded-xl border-2 border-[#111111] bg-[#F4D738] px-3 py-1 text-xs font-bold text-[#111111] hover:bg-[#FFDB58] cursor-pointer"
                              >
                                {item.status === "completed" ? "Reopen" : "Complete"}
                              </button>
                            ) : null}
                            <Link
                              href={item.href}
                              className="inline-flex items-center rounded-xl border-2 border-[#111111] bg-[#87CEEB] px-3 py-1 text-xs font-bold text-[#111111] hover:bg-[#69D2E7]"
                            >
                              Open
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <div className="py-10 text-center text-sm font-medium text-[var(--text-secondary)]">
                No matching schedule entries found.
              </div>
            )}
          </div>
        ) : viewMode === "block" ? (
          <div className="pt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {weekDays.map((day) => {
              const dayItems = itemsByDate.get(day) ?? [];
              const isToday = day === todayLocal;
              return (
                <div
                  key={day}
                  className={cn(
                    "rounded-2xl border-2 p-3 space-y-2.5",
                    isToday
                      ? "border-[var(--border-ink)] bg-[var(--canvas-today)] shadow-[2px_2px_0_var(--shadow-ink)]"
                      : "border-[var(--border-subtle)] bg-[var(--surface-elevated)]"
                  )}
                >
                  <div className="flex items-baseline justify-between">
                    <span className="text-lg font-extrabold tabular-nums">
                      {Number(day.slice(8))}
                    </span>
                    <span className="text-xs font-bold text-[var(--text-muted)]">
                      / {getWeekdayShort(day)}
                    </span>
                  </div>
                  {dayItems.length ? (
                    <div className="space-y-2">
                      {dayItems.map((it) => (
                        <Link
                          key={it.id}
                          href={it.href}
                          className={cn(
                            "block rounded-xl border-2 border-[#111111] px-2.5 py-2 text-xs font-bold shadow-[2px_2px_0_#111111] transition-transform hover:-translate-y-0.5",
                            PASTEL_TONE_STYLES[it.colorTone].bg
                          )}
                        >
                          <p className="truncate">{it.title}</p>
                          <p className="text-[10px] opacity-80 tabular-nums">
                            {it.startTime} – {it.endTime}
                          </p>
                        </Link>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs font-medium text-[var(--text-muted)] py-4 text-center">
                      Clear
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          /* Default CARD Timeline View */
          <div className="pt-4">
            {/* Mobile Single-Day Header & Stack (< md) */}
            <div className="space-y-3 md:hidden">
              {!selectedDayProp ? (
                <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                  {weekDays.map((day) => {
                    const active = selectedDay === day;
                    const isToday = day === todayLocal;
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => setSelectedDay(day)}
                        className={cn(
                          "flex min-w-[60px] flex-1 flex-col items-center rounded-xl border-2 py-2 px-2 text-xs cursor-pointer transition-all",
                          active
                            ? "border-[#111111] bg-[#FF6B6B] text-white shadow-[2px_2px_0_#111111]"
                            : isToday
                              ? "border-[#111111] bg-[#FDFD96] text-[#111111]"
                              : "border-[var(--border-subtle)] bg-[var(--surface-card)]"
                        )}
                      >
                        <span className="text-sm font-extrabold tabular-nums">
                          {Number(day.slice(8))}
                        </span>
                        <span className="text-[10px] font-bold opacity-85">
                          {getWeekdayShort(day)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[var(--text-muted)]">
                    Schedule · {selectedDay}
                  </span>
                  <Badge tone="lemon">{visibleMobileItems.length} items</Badge>
                </div>
              )}

              {visibleMobileItems.length ? (
                visibleMobileItems.map((item) => (
                  <TimelinePastelCard
                    key={item.id}
                    item={item}
                    simpleCard={simpleCard}
                    onOpenMenu={() => setActiveActionItem(item)}
                    onToggleChecklist={handleChecklistToggle}
                    onStatusChange={handleTaskStatus}
                    showDualButtons
                  />
                ))
              ) : (
                <div className="rounded-2xl border-2 border-dashed border-[var(--border-subtle)] bg-[var(--bg-cream)]/60 p-6 text-center text-sm font-medium text-[var(--text-secondary)]">
                  Nothing scheduled for {selectedDay}. Tap Quick Add to schedule a
                  task.
                </div>
              )}
            </div>

            {/* Desktop 5-Column Hourly Timeline Grid (>= md) with min-width scroll safety (FIX-028) */}
            <div className="hidden md:block overflow-x-auto pb-1">
              <div className="grid min-w-[960px] grid-cols-[54px_repeat(5,minmax(176px,1fr))] gap-2.5">
              {/* Time Gutter */}
              <div className="pt-12 space-y-8 text-[11px] font-bold tabular-nums text-[var(--text-muted)]">
                {timeLabels.map((t) => (
                  <div key={t} className="h-6">
                    {t}
                  </div>
                ))}
              </div>

              {/* 5 Day Columns */}
              {weekDays.map((day) => {
                const dayItems = itemsByDate.get(day) ?? [];
                const isToday = day === todayLocal;
                return (
                  <div
                    key={day}
                    className={cn(
                      "relative flex flex-col rounded-[18px] border-2 p-2 transition-colors min-h-[340px] timeline-grid-bg",
                      isToday
                        ? "border-[var(--border-ink)] bg-[var(--canvas-today)]"
                        : "border-[var(--border-subtle)] bg-transparent"
                    )}
                  >
                    <div className="mb-3 flex flex-col items-center pb-1">
                      <div className="flex items-baseline gap-1">
                        <span
                          className={cn(
                            "text-xl font-extrabold tabular-nums",
                            isToday
                              ? "text-[var(--text-primary)]"
                              : "text-[var(--text-muted)]"
                          )}
                        >
                          {Number(day.slice(8))}
                        </span>
                        <span className="text-[11px] font-bold text-[var(--text-muted)]">
                          /{getWeekdayShort(day)}
                        </span>
                      </div>
                      {isToday ? (
                        <div className="mt-1 flex flex-col items-center">
                          <span className="h-2.5 w-2.5 rounded-full border border-[#111111] bg-[#FF6B6B]" />
                          <span className="h-2 w-[2px] bg-[var(--border-ink)]" />
                        </div>
                      ) : (
                        <div className="mt-1 h-[18px]" />
                      )}
                    </div>

                    <div className="flex-1 space-y-2.5">
                      {dayItems.length ? (
                        dayItems.map((item) => (
                          <TimelinePastelCard
                            key={item.id}
                            item={item}
                            simpleCard={simpleCard}
                            onOpenMenu={() => setActiveActionItem(item)}
                            onToggleChecklist={handleChecklistToggle}
                            onStatusChange={handleTaskStatus}
                          />
                        ))
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setNewDate(day);
                            setQuickTaskOpen(true);
                          }}
                          className="mt-6 flex w-full flex-col items-center justify-center gap-1 rounded-[16px] border-2 border-dashed border-[var(--border-subtle)] py-8 text-[11px] font-bold text-[var(--text-muted)] opacity-70 hover:opacity-100 hover:border-[var(--border-ink)] transition-opacity cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add slot
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Neo-Brutalist Timeline Utility Dock */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-[var(--border-ink)] bg-[var(--bg-cream)] px-4 py-3 text-xs text-[var(--text-primary)]">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowSettingsBar((v) => !v)}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-card)] px-3 py-1 font-bold text-[var(--text-primary)] shadow-[2px_2px_0_var(--shadow-ink)] hover:bg-[#FDFD96] hover:text-[#111111] cursor-pointer"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Filters
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setColorFilter("all")}
              className={cn(
                "inline-flex h-7 w-7 items-center justify-center rounded-full border-2 cursor-pointer",
                colorFilter === "all"
                  ? "border-[var(--border-ink)] bg-[var(--surface-card)] shadow-[1px_1px_0_var(--shadow-ink)]"
                  : "border-transparent"
              )}
              title="All colors"
              aria-label="Filter all colors"
            >
              <span className="h-4 w-4 rounded-full border border-[#111111] bg-white" />
            </button>
            {SWATCH_COLORS.slice(0, 5).map((sw) => (
              <button
                key={sw.value}
                type="button"
                onClick={() =>
                  setColorFilter((cur) => (cur === sw.value ? "all" : sw.value))
                }
                title={`Filter ${sw.label}`}
                aria-label={`Filter color ${sw.label}`}
                className={cn(
                  "inline-flex h-7 w-7 items-center justify-center rounded-full border-2 cursor-pointer transition-transform",
                  colorFilter === sw.value
                    ? "border-[var(--border-ink)] bg-white scale-110 shadow-[1px_1px_0_var(--shadow-ink)]"
                    : "border-transparent"
                )}
              >
                <span
                  style={{ backgroundColor: sw.hex }}
                  className="h-4 w-4 rounded-full border border-[#111111]"
                />
              </button>
            ))}
          </div>
        </div>

        {showSettingsBar ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {(["all", "task", "routine", "reminder", "bill"] as const).map(
              (kind) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => setKindFilter(kind)}
                  className={cn(
                    "min-h-[34px] rounded-xl border-2 border-[var(--border-ink)] px-2.5 py-1 text-[11px] font-bold capitalize cursor-pointer",
                    kindFilter === kind
                      ? "bg-[#F4D738] text-[#111111]"
                      : "bg-[var(--surface-card)] text-[var(--text-primary)] hover:bg-[#FDFD96] hover:text-[#111111]"
                  )}
                >
                  {kind === "all" ? "All Types" : `${kind}s`}
                </button>
              )
            )}
          </div>
        ) : null}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setStatusScope((s) => (s === "archived" ? "active" : "archived"))
            }
            className={cn(
              "inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border-2 border-[var(--border-ink)] px-3 py-1 font-bold transition-colors cursor-pointer",
              statusScope === "archived"
                ? "bg-[#F4D738] text-[#111111]"
                : "bg-[var(--surface-card)] text-[var(--text-primary)] hover:bg-[#FDFD96] hover:text-[#111111]"
            )}
          >
            <Archive className="h-3.5 w-3.5" />
            <span>Archived</span>
            <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full border border-[#111111] bg-[#E3DFF2] px-1 text-[10px] font-extrabold text-[#111111] tabular-nums">
              {archivedCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              setStatusScope((s) => (s === "completed" ? "active" : "completed"))
            }
            className={cn(
              "inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border-2 border-[var(--border-ink)] px-3 py-1 font-bold transition-colors cursor-pointer",
              statusScope === "completed"
                ? "bg-[#BAFCA2] text-[#111111]"
                : "bg-[var(--surface-card)] text-[var(--text-primary)] hover:bg-[#BAFCA2] hover:text-[#111111]"
            )}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Completed</span>
            <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full border border-[#111111] bg-[#BAFCA2] px-1 text-[10px] font-extrabold text-[#111111] tabular-nums">
              {completedCount}
            </span>
          </button>
        </div>
      </div>

      {/* Responsive Bottom Sheet for Item Context Actions (Zero Edge Clipping on Mobile) */}
      <BrutalBottomSheet
        open={Boolean(activeActionItem)}
        onClose={() => setActiveActionItem(null)}
        title={activeActionItem?.title ?? "Item Actions"}
      >
        {activeActionItem ? (
          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-[var(--text-secondary)]">
              {activeActionItem.localDate} · {activeActionItem.startTime} –{" "}
              {activeActionItem.endTime} · {activeActionItem.category}
            </p>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <Button
                type="button"
                variant="lemon"
                onClick={() => handleSetReminder(activeActionItem)}
              >
                <BellPlus className="h-4 w-4" />
                Set Reminder
              </Button>
              <Link
                href={activeActionItem.href}
                onClick={() => setActiveActionItem(null)}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border-2 border-[#111111] bg-[#87CEEB] px-4 text-sm font-bold text-[#111111] shadow-[3px_3px_0_#111111] hover:bg-[#69D2E7]"
              >
                <CalendarIcon className="h-4 w-4" />
                Open Module
              </Link>
              {activeActionItem.kind === "task" ? (
                <>
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() =>
                      handleTaskStatus(
                        activeActionItem,
                        activeActionItem.status === "completed"
                          ? "todo"
                          : "completed"
                      )
                    }
                  >
                    <Check className="h-4 w-4" />
                    {activeActionItem.status === "completed"
                      ? "Reopen Task"
                      : "Mark Complete"}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => handleTaskStatus(activeActionItem, "archived")}
                  >
                    <Archive className="h-4 w-4" />
                    Archive
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    className="sm:col-span-2"
                    onClick={() => handleDeleteTask(activeActionItem)}
                  >
                    <Trash2 className="h-4 w-4" />
                    Delete Task
                  </Button>
                </>
              ) : null}
            </div>
          </div>
        ) : null}
      </BrutalBottomSheet>
    </div>
  );
}

function TimelinePastelCard({
  item,
  simpleCard,
  showDualButtons = false,
  onOpenMenu,
  onToggleChecklist,
  onStatusChange,
}: {
  item: TimelineItem;
  simpleCard: boolean;
  showDualButtons?: boolean;
  onOpenMenu: () => void;
  onToggleChecklist: (item: TimelineItem, step: TaskChecklistItem) => void;
  onStatusChange: (
    item: TimelineItem,
    status: "completed" | "todo" | "archived"
  ) => void;
}) {
  const palette = PASTEL_TONE_STYLES[item.colorTone];
  const checklist = item.checklist ?? [];
  const doneCount = checklist.filter((c) => c.done).length;
  const pct = checklist.length
    ? Math.round((doneCount * 100) / checklist.length)
    : item.status === "completed"
      ? 100
      : 0;

  return (
    <div
      className={cn(
        "relative rounded-[18px] border-2 border-[#111111] p-3 shadow-[2px_3px_0_#111111] transition-transform hover:-translate-y-0.5",
        palette.bg,
        item.status === "completed" && "opacity-75"
      )}
    >
      {/* Header Row */}
      <div className="flex items-start justify-between gap-1.5">
        <div className="min-w-0 flex-1">
          <Link
            href={item.href}
            className={cn(
              "block text-[13px] font-extrabold leading-snug hover:underline line-clamp-2",
              item.status === "completed" && "line-through"
            )}
          >
            {item.title}
          </Link>
          <p className="mt-0.5 text-[11px] font-bold opacity-80 tabular-nums whitespace-nowrap">
            {item.startTime} – {item.endTime}
          </p>
        </div>

        <button
          type="button"
          aria-label={`Actions for ${item.title}`}
          onClick={onOpenMenu}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#111111] bg-[#FFFDF7] text-[#111111] hover:bg-[#F4D738] cursor-pointer"
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </div>

      {/* Detailed card body */}
      {!simpleCard ? (
        <div className="mt-2.5 space-y-2">
          {checklist.length > 0 ? (
            <>
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span>
                  Completed: {doneCount}/{checklist.length}
                </span>
              </div>
              <StripedProgressBar valuePct={pct} showLabel={false} />
              <div className="space-y-1 pt-0.5">
                {checklist.slice(0, 4).map((step) => (
                  <label
                    key={step.id}
                    className="flex items-center gap-2 text-xs font-semibold cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={step.done}
                      onChange={() => onToggleChecklist(item, step)}
                      className="h-4 w-4 rounded accent-[#111111]"
                    />
                    <span className={step.done ? "line-through opacity-65" : ""}>
                      {step.label}
                    </span>
                  </label>
                ))}
              </div>
            </>
          ) : item.subtitle ? (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[#111111] bg-[#FFFDF7]/80 px-2.5 py-1.5 text-[11px] font-bold">
              <span className="truncate">{item.subtitle}</span>
              <span className="uppercase text-[10px] tracking-wider opacity-75">
                {item.kind}
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-bold">
              <span className="truncate">{item.category}</span>
              <span className="rounded-full border border-[#111111] bg-[#FFFDF7] px-2 py-0.5 text-[10px] capitalize shrink-0">
                {item.kind}
              </span>
            </div>
          )}

          {/* Dual Neo-Brutalist Buttons matching Image 3 left (EDIT/DONE yellow + OPEN/SHARE cyan) */}
          {showDualButtons ? (
            <div className="grid grid-cols-2 gap-2 pt-1">
              {item.kind === "task" ? (
                <button
                  type="button"
                  onClick={() =>
                    onStatusChange(
                      item,
                      item.status === "completed" ? "todo" : "completed"
                    )
                  }
                  className="min-h-[38px] rounded-xl border-2 border-[#111111] bg-[#F4D738] px-3 text-xs font-extrabold uppercase tracking-wide text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#FFDB58] brutal-press cursor-pointer"
                >
                  {item.status === "completed" ? "REOPEN" : "DONE"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenMenu}
                  className="min-h-[38px] rounded-xl border-2 border-[#111111] bg-[#F4D738] px-3 text-xs font-extrabold uppercase tracking-wide text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#FFDB58] brutal-press cursor-pointer"
                >
                  REMIND
                </button>
              )}
              <Link
                href={item.href}
                className="inline-flex min-h-[38px] items-center justify-center rounded-xl border-2 border-[#111111] bg-[#87CEEB] px-3 text-xs font-extrabold uppercase tracking-wide text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#69D2E7] brutal-press"
              >
                OPEN
              </Link>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
