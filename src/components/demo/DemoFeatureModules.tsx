"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Coffee,
  Flame,
  Home,
  LayoutGrid,
  Plus,
  ShoppingBasket,
  Sparkles,
  Target,
  Utensils,
  Wallet,
  Wifi,
  WifiOff,
  ZoomIn,
} from "lucide-react";
import { AnalyticsStrip } from "@/components/dashboard/AnalyticsStrip";
import { HeroCountdownCard } from "@/components/dashboard/HeroCountdownCard";
import { WeekStripCalendar } from "@/components/dashboard/WeekStripCalendar";
import { HighlighterSwatch } from "@/components/ui/neo-artwork";
import {
  Badge,
  Button,
  PASTEL_TONE_STYLES,
  SegmentedControl,
  StatusBanner,
  StripedProgressBar,
} from "@/components/ui/primitives";
import { formatMinorCurrency, subtractMinor } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  DEMO_STEPS,
  DEMO_TODAY_LOCAL,
  buildDemoAnalytics,
  type DemoSandboxState,
  type DemoStepId,
  type DemoStepSpec,
} from "./demo-data";

export function DemoZoomFrame({
  spec,
  isActive,
  zoomMode,
  isTried,
  canPrev,
  canNext,
  onSelectStep,
  onPrev,
  onNext,
  children,
}: {
  spec: DemoStepSpec;
  isActive: boolean;
  zoomMode: boolean;
  isTried: boolean;
  canPrev: boolean;
  canNext: boolean;
  onSelectStep: () => void;
  onPrev: () => void;
  onNext: () => void;
  children: React.ReactNode;
}) {
  const toneStyle = PASTEL_TONE_STYLES[spec.tone];
  const dimmed = zoomMode && !isActive;

  return (
    <motion.section
      id={`step-${spec.id}`}
      aria-label={`Step ${spec.stepNumber}: ${spec.title}`}
      onClick={() => {
        if (dimmed) onSelectStep();
      }}
      animate={{
        scale: zoomMode ? (isActive ? 1.02 : 0.98) : 1,
        opacity: dimmed ? 0.42 : 1,
      }}
      transition={{ type: "spring", stiffness: 260, damping: 24 }}
      className={cn(
        "relative rounded-[24px] border-2 border-[#111111] bg-[#FFFDF7] p-4 sm:p-6 transition-shadow origin-center",
        isActive
          ? "z-20 ring-4 ring-[#F4D738] shadow-[6px_7px_0_#111111]"
          : "z-10 shadow-[3px_3px_0_#111111]",
        dimmed && "cursor-pointer hover:opacity-70"
      )}
    >
      {/* Zoom Spotlight Coachmark Header */}
      <div className="mb-4 flex flex-col gap-3 border-b-2 border-[#111111]/15 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border-2 border-[#111111] px-3 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-[#111111]",
                toneStyle.bg
              )}
            >
              <span>
                Step {spec.stepNumber} / {DEMO_STEPS.length}
              </span>
              <span>·</span>
              <span>{spec.moduleTag}</span>
            </span>
            {isActive ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#111111] bg-[#111111] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-[#F4D738]">
                <ZoomIn className="h-3 w-3" aria-hidden="true" />
                Zoom Focus
              </span>
            ) : null}
            {isTried ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#111111] bg-[#BAFCA2] px-2.5 py-0.5 text-[10px] font-extrabold text-[#111111]">
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                Tried
              </span>
            ) : null}
          </div>

          {!isActive ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectStep();
              }}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border-2 border-[#111111] bg-[#F4D738] px-3 text-xs font-extrabold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#FFDB58] cursor-pointer"
            >
              <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
              Zoom Here
            </button>
          ) : null}
        </div>

        <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-[#111111]">
          {spec.title}
        </h2>

        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-2xl border-2 border-[#111111] bg-[#FAF6EE] p-3.5">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#434343]">
              How It Works
            </p>
            <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-[#111111]">
              {spec.howItWorks}
            </p>
          </div>
          <div className="rounded-2xl border-2 border-[#111111] bg-[#FDFD96]/55 p-3.5">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#111111]">
              How To Operate
            </p>
            <ol className="mt-1.5 space-y-1 text-xs sm:text-sm text-[#111111] list-decimal list-inside">
              {spec.howToOperate.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ol>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#111111] bg-[#DAF5F0] px-3 py-2 text-xs font-bold text-[#111111]">
          <span>Try it live: {spec.tryPrompt}</span>
          {isActive ? (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onPrev}
                disabled={!canPrev}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#111111] bg-[#FFFDF7] px-2.5 text-xs font-bold disabled:opacity-40 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Prev
              </button>
              <button
                type="button"
                onClick={onNext}
                disabled={!canNext}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#111111] bg-[#F4D738] px-2.5 text-xs font-extrabold disabled:opacity-40 cursor-pointer"
              >
                Next
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {/* Live Interactive Sandbox Area */}
      <div className={cn(dimmed && "pointer-events-none")}>{children}</div>
    </motion.section>
  );
}

export function DemoOverviewModule({
  onJumpToStep,
  onMarkTried,
}: {
  onJumpToStep: (id: DemoStepId) => void;
  onMarkTried: () => void;
}) {
  const [activeTab, setActiveTab] = useState<
    "overview" | "tasks" | "finance" | "ration"
  >("overview");
  const [quickAddPreview, setQuickAddPreview] = useState(false);

  const dockItems = [
    { key: "overview" as const, label: "Home", icon: Home, jump: "countdown" as const },
    { key: "tasks" as const, label: "Tasks", icon: Clock, jump: "routines" as const },
    { key: "finance" as const, label: "Finance", icon: Wallet, jump: "finance" as const },
    { key: "ration" as const, label: "Ration", icon: ShoppingBasket, jump: "ration" as const },
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border-2 border-[#111111] bg-[#FAF6EE] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wider text-[#434343]">
              Mobile Floating Pill Dock
            </span>
            <Badge tone="mint">Tap any tab</Badge>
          </div>
          <div className="flex items-center justify-around rounded-full border-2 border-[#111111] bg-[#FFFDF7] px-2 py-1.5 shadow-[3px_3px_0_#111111]">
            {dockItems.map((tab) => {
              const Icon = tab.icon;
              const isSelected = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.key);
                    onMarkTried();
                    onJumpToStep(tab.jump);
                  }}
                  className="relative flex min-h-[44px] flex-1 flex-col items-center justify-center rounded-full px-1 text-[11px] font-bold cursor-pointer"
                >
                  {isSelected ? (
                    <HighlighterSwatch className="absolute inset-x-0.5 top-[58%] -translate-y-1/2 h-7 w-[calc(100%-4px)]" />
                  ) : null}
                  <Icon className="relative z-10 h-4 w-4 text-[#111111]" />
                  <span className="relative z-10 text-[#111111]">{tab.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setQuickAddPreview((v) => !v);
                onMarkTried();
              }}
              aria-label="Toggle Quick Add demo"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-[#111111] bg-[#F4D738] text-[#111111] shadow-[2px_2px_0_#111111] cursor-pointer"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
            </button>
          </div>
          {quickAddPreview ? (
            <div className="rounded-xl border-2 border-[#111111] bg-[#FDFD96] p-3 text-xs font-bold text-[#111111] space-y-2">
              <p>Quick Add (+) opens fast shortcuts across modules:</p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => onJumpToStep("finance")}
                  className="rounded-lg border border-[#111111] bg-[#FFFDF7] px-2.5 py-1 hover:bg-[#87CEEB] cursor-pointer"
                >
                  + Add Expense
                </button>
                <button
                  type="button"
                  onClick={() => onJumpToStep("ration")}
                  className="rounded-lg border border-[#111111] bg-[#FFFDF7] px-2.5 py-1 hover:bg-[#BAFCA2] cursor-pointer"
                >
                  + Shopping List
                </button>
                <button
                  type="button"
                  onClick={() => onJumpToStep("habits-goals")}
                  className="rounded-lg border border-[#111111] bg-[#FFFDF7] px-2.5 py-1 hover:bg-[#C4A1FF] cursor-pointer"
                >
                  + Log Habit
                </button>
              </div>
            </div>
          ) : null}
        </div>

        <div className="rounded-2xl border-2 border-[#111111] bg-[#F4D738] p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wider text-[#111111]">
              Jump To Any Feature
            </span>
            <LayoutGrid className="h-4 w-4 text-[#111111]" />
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {[
              { id: "finance" as const, label: "Finance Budgets", tone: "bg-[#69D2E7]" },
              { id: "ration" as const, label: "Ration Checkout", tone: "bg-[#BAFCA2]" },
              { id: "ai-gate" as const, label: "AI Draft Gate", tone: "bg-[#FFB2EF]" },
              { id: "offline-sync" as const, label: "Offline Sync", tone: "bg-[#FFFDF7]" },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onMarkTried();
                  onJumpToStep(item.id);
                }}
                className={cn(
                  "flex min-h-[42px] items-center justify-between rounded-xl border-2 border-[#111111] px-3 text-xs font-extrabold text-[#111111] shadow-[2px_2px_0_#111111] hover:translate-x-[1px] hover:translate-y-[1px] cursor-pointer",
                  item.tone
                )}
              >
                <span className="truncate">{item.label}</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function DemoCountdownModule({
  state,
  initialNowMs,
  onSelectDay,
  onCompleteFocus,
}: {
  state: DemoSandboxState;
  initialNowMs: number;
  onSelectDay: (day: string) => void;
  onCompleteFocus: (quickNote: string) => void;
}) {
  const currentFocus = state.focusQueue[0] ?? null;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="space-y-4">
        <WeekStripCalendar
          todayLocal={DEMO_TODAY_LOCAL}
          selectedDay={state.selectedDay}
          onSelectDay={onSelectDay}
          eventDates={[DEMO_TODAY_LOCAL, "2026-12-28", "2026-12-30"]}
        />
        <div className="rounded-2xl border-2 border-[#111111] bg-[#FAF6EE] p-4 text-xs sm:text-sm space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-extrabold">
              Selected Day: <span className="tabular-nums">{state.selectedDay}</span>
            </span>
            <Badge tone="mint">
              {state.completedFocusCount} Completed Today
            </Badge>
          </div>
          {state.lastCompletionNote ? (
            <StatusBanner
              tone="success"
              message={`Completed focus item! Note saved: "${state.lastCompletionNote}"`}
            />
          ) : (
            <p className="text-[var(--text-secondary)]">
              Notice how the red badge tracks your selected date and dot indicators
              preview scheduled tasks and bills.
            </p>
          )}
        </div>
        <AnalyticsStrip data={buildDemoAnalytics(state)} />
      </div>

      <HeroCountdownCard
        focus={currentFocus}
        displayName="Aarav Demo"
        initialNowMs={initialNowMs}
        onDemoComplete={(_item, note) => onCompleteFocus(note)}
      />
    </div>
  );
}

export function DemoTimelineModule({
  state,
  onToggleItemDone,
}: {
  state: DemoSandboxState;
  onToggleItemDone: (itemId: string) => void;
}) {
  const [viewMode, setViewMode] = useState<"card" | "block" | "table">("card");
  const [kindFilter, setKindFilter] = useState<"all" | "task" | "routine" | "bill">("all");

  const visibleItems = state.timelineItems.filter((item) =>
    kindFilter === "all" ? true : item.kind === kindFilter
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          value={viewMode}
          onChange={setViewMode}
          options={[
            { value: "card", label: "Card" },
            { value: "block", label: "Block" },
            { value: "table", label: "Table" },
          ]}
        />
        <div className="flex flex-wrap items-center gap-1.5">
          {(["all", "task", "routine", "bill"] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setKindFilter(k)}
              className={cn(
                "min-h-[36px] rounded-xl border-2 border-[#111111] px-3 text-[11px] font-extrabold uppercase cursor-pointer",
                kindFilter === k
                  ? "bg-[#F4D738] text-[#111111] shadow-[2px_2px_0_#111111]"
                  : "bg-[#FFFDF7] text-[#111111] hover:bg-[#FDFD96]"
              )}
            >
              {k === "all" ? "ALL" : `${k}s`}
            </button>
          ))}
        </div>
      </div>

      <div
        className={cn(
          viewMode === "block"
            ? "grid gap-3 sm:grid-cols-2"
            : viewMode === "table"
              ? "divide-y-2 divide-[#111111] rounded-2xl border-2 border-[#111111] bg-[#FFFDF7] overflow-hidden"
              : "space-y-2.5"
        )}
      >
        {visibleItems.map((item) => {
          const done = item.status === "completed";
          const tone = PASTEL_TONE_STYLES[item.colorTone];
          return (
            <div
              key={item.id}
              className={cn(
                "flex flex-wrap items-center justify-between gap-3 p-3.5",
                viewMode !== "table" &&
                  cn(
                    "rounded-2xl border-2 border-[#111111] shadow-[2px_2px_0_#111111]",
                    done ? "bg-[#FAF6EE] opacity-75" : tone.bg
                  )
              )}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md border border-[#111111] bg-[#FFFDF7] px-2 py-0.5 text-[10px] font-extrabold uppercase">
                    {item.kind}
                  </span>
                  <span className="text-xs font-bold tabular-nums text-[#434343]">
                    {item.localDate} · {item.startTime}
                  </span>
                </div>
                <p
                  className={cn(
                    "mt-1 text-sm font-extrabold text-[#111111]",
                    done && "line-through"
                  )}
                >
                  {item.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onToggleItemDone(item.id)}
                className={cn(
                  "inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border-2 border-[#111111] px-3 text-xs font-extrabold cursor-pointer",
                  done
                    ? "bg-[#BAFCA2] text-[#111111]"
                    : "bg-[#FFFDF7] text-[#111111] hover:bg-[#F4D738]"
                )}
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                {done ? "Completed" : "Mark Done"}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function DemoFinanceModule({
  state,
  onLogSampleExpense,
}: {
  state: DemoSandboxState;
  onLogSampleExpense: (title: string, amountMinor: number) => void;
}) {
  const remainingMinor = subtractMinor(
    state.budgetLimitMinor,
    state.budgetSpentMinor
  );
  const pct = Math.min(
    100,
    Math.round((state.budgetSpentMinor * 100) / state.budgetLimitMinor)
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border-2 border-[#111111] bg-[#69D2E7] p-4 shadow-[2px_2px_0_#111111]">
          <p className="text-[11px] font-extrabold uppercase">Primary UPI Wallet</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums">
            {formatMinorCurrency(state.walletBalanceMinor, "INR")}
          </p>
        </div>
        <div className="rounded-2xl border-2 border-[#111111] bg-[#FAF6EE] p-4 shadow-[2px_2px_0_#111111]">
          <p className="text-[11px] font-extrabold uppercase">Actual Spent</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums">
            {formatMinorCurrency(state.budgetSpentMinor, "INR")}
          </p>
        </div>
        <div className="rounded-2xl border-2 border-[#111111] bg-[#BAFCA2] p-4 shadow-[2px_2px_0_#111111]">
          <p className="text-[11px] font-extrabold uppercase">Budget Remaining</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums">
            {formatMinorCurrency(remainingMinor, "INR")}
          </p>
        </div>
      </div>

      <div className="rounded-2xl border-2 border-[#111111] bg-[#FFFDF7] p-4 space-y-2.5">
        <div className="flex items-center justify-between text-xs font-extrabold">
          <span>Monthly Household Budget ({formatMinorCurrency(state.budgetLimitMinor, "INR")})</span>
          <span className="tabular-nums">{pct}% used</span>
        </div>
        <StripedProgressBar valuePct={pct} />
        <div className="flex flex-wrap items-center gap-2 pt-2">
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => onLogSampleExpense("Specialty Coffee", 25000)}
          >
            <Coffee className="h-4 w-4" aria-hidden="true" />
            Log ₹250 Coffee
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => onLogSampleExpense("Quick Cab Ride", 18000)}
          >
            + Log ₹180 Ride
          </Button>
        </div>
      </div>

      <div className="rounded-2xl border-2 border-[#111111] bg-[#FAF6EE] p-3.5 space-y-2">
        <p className="text-xs font-extrabold uppercase text-[#434343]">
          Recent Ledger Entries (Actual)
        </p>
        <ul className="divide-y divide-[#111111]/15 text-xs sm:text-sm">
          {state.transactions.slice(0, 4).map((tx) => (
            <li key={tx.id} className="flex items-center justify-between py-2 gap-2">
              <div className="min-w-0">
                <p className="font-bold truncate">{tx.title}</p>
                <p className="text-[11px] text-[#434343]">
                  {tx.category} · {tx.timeLabel}
                </p>
              </div>
              <span className="font-extrabold tabular-nums">
                -{formatMinorCurrency(tx.amountMinor, "INR")}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function DemoRationModule({
  state,
  onToggleRationItem,
  onConfirmPurchase,
}: {
  state: DemoSandboxState;
  onToggleRationItem: (itemId: string) => void;
  onConfirmPurchase: () => void;
}) {
  const checkedTotalMinor = state.rationItems
    .filter((i) => i.checked)
    .reduce((acc, item) => acc + item.priceMinor, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-[#111111] bg-[#FAF6EE] p-3.5">
        <div>
          <p className="text-sm font-extrabold">December Monthly Ration List</p>
          <p className="text-xs text-[#434343]">
            {state.rationConfirmed
              ? "Confirmed Actual — synced directly to Finance Ledger!"
              : "Status: Planned (budget untouched until checkout)"}
          </p>
        </div>
        <Badge tone={state.rationConfirmed ? "mint" : "lemon"}>
          {state.rationConfirmed ? "Confirmed Actual" : "Planned"}
        </Badge>
      </div>

      <div className="space-y-2">
        {state.rationItems.map((item) => (
          <label
            key={item.id}
            className="flex min-h-[46px] items-center justify-between gap-3 rounded-xl border-2 border-[#111111] bg-[#FFFDF7] px-3.5 py-2 cursor-pointer hover:bg-[#FDFD96]/40"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <input
                type="checkbox"
                checked={item.checked}
                disabled={state.rationConfirmed}
                onChange={() => onToggleRationItem(item.id)}
                className="h-4 w-4 accent-[#111111]"
              />
              <span className="text-sm font-bold truncate">
                {item.name} ({item.qty})
              </span>
            </span>
            <span className="text-sm font-extrabold tabular-nums">
              {formatMinorCurrency(item.priceMinor, "INR")}
            </span>
          </label>
        ))}
      </div>

      {state.rationConfirmed ? (
        <StatusBanner
          tone="success"
          message={`Confirmed ${formatMinorCurrency(checkedTotalMinor, "INR")} actual ration checkout! Check Step 4 Finance to see the linked expense.`}
        />
      ) : (
        <Button
          type="button"
          variant="primary"
          disabled={checkedTotalMinor === 0}
          onClick={onConfirmPurchase}
          className="w-full sm:w-auto"
        >
          <ShoppingBasket className="h-4 w-4" aria-hidden="true" />
          Confirm Purchase ({formatMinorCurrency(checkedTotalMinor, "INR")})
        </Button>
      )}
    </div>
  );
}

export function DemoRoutinesModule({
  state,
  onToggleStep,
  onSnoozeReminder,
}: {
  state: DemoSandboxState;
  onToggleStep: (stepId: string) => void;
  onSnoozeReminder: () => void;
}) {
  const doneSteps = state.routineSteps.filter((s) => s.done).length;
  const pct = Math.round((doneSteps * 100) / state.routineSteps.length);

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="rounded-2xl border-2 border-[#111111] bg-[#87CEEB]/35 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-sm font-extrabold">
            <Calendar className="h-4 w-4" />
            Morning Reset Routine
          </span>
          <Badge tone="sky">Asia/Kolkata</Badge>
        </div>
        <StripedProgressBar valuePct={pct} />
        <div className="space-y-2">
          {state.routineSteps.map((step) => (
            <label
              key={step.id}
              className="flex min-h-[42px] items-center gap-2.5 rounded-xl border-2 border-[#111111] bg-[#FFFDF7] px-3 py-2 text-xs sm:text-sm font-bold cursor-pointer"
            >
              <input
                type="checkbox"
                checked={step.done}
                onChange={() => onToggleStep(step.id)}
                className="h-4 w-4 accent-[#111111]"
              />
              <span className={step.done ? "line-through text-[#434343]" : ""}>
                {step.label}
              </span>
            </label>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border-2 border-[#111111] bg-[#FFFDF7] p-4 flex flex-col justify-between gap-3">
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-sm font-extrabold">
              <Bell className="h-4 w-4" />
              Time-Locked Reminder
            </span>
            <Badge tone={state.reminderSnoozed ? "lemon" : "mint"}>
              {state.reminderTimeLabel}
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-[#434343]">
            Water plants &amp; check evening hydration goal. Quiet hours are
            automatically respected on mobile Web Push.
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          disabled={state.reminderSnoozed}
          onClick={onSnoozeReminder}
        >
          {state.reminderSnoozed
            ? "Snoozed to 09:00 PM"
            : "Snooze Alert +1 Hour"}
        </Button>
      </div>
    </div>
  );
}

export function DemoHabitsGoalsModule({
  state,
  onLogHabit,
  onAddGoalMilestone,
}: {
  state: DemoSandboxState;
  onLogHabit: () => void;
  onAddGoalMilestone: () => void;
}) {
  const goalPct = Math.min(
    100,
    Math.round((state.goalSavedMinor * 100) / state.goalTargetMinor)
  );

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="rounded-2xl border-2 border-[#111111] bg-[#BAFCA2]/60 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-sm font-extrabold">
            <Flame className="h-4 w-4 text-[#FF7A5C]" />
            Morning Deep Work (30m)
          </span>
          <Badge tone="lemon">{state.habitStreak} day streak</Badge>
        </div>
        <p className="text-xs text-[#434343]">
          Log once per local day to grow your streak gauge across the dashboard.
        </p>
        <Button
          type="button"
          variant="primary"
          disabled={state.habitLoggedToday}
          onClick={onLogHabit}
          className="w-full"
        >
          {state.habitLoggedToday ? "Logged Today ✓" : "+1 Day Streak"}
        </Button>
      </div>

      <div className="rounded-2xl border-2 border-[#111111] bg-[#E3DFF2] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-sm font-extrabold">
            <Target className="h-4 w-4" />
            Emergency Reserve Goal
          </span>
          <span className="text-xs font-extrabold tabular-nums">
            {formatMinorCurrency(state.goalSavedMinor, "INR")} /{" "}
            {formatMinorCurrency(state.goalTargetMinor, "INR")}
          </span>
        </div>
        <StripedProgressBar valuePct={goalPct} />
        <Button
          type="button"
          variant="secondary"
          disabled={state.goalSavedMinor >= state.goalTargetMinor}
          onClick={onAddGoalMilestone}
          className="w-full"
        >
          +₹2,500 Toward Milestone
        </Button>
      </div>
    </div>
  );
}

export function DemoNutritionModule({
  state,
  onLogSampleMeal,
  onSendIngredientsToRation,
}: {
  state: DemoSandboxState;
  onLogSampleMeal: () => void;
  onSendIngredientsToRation: () => void;
}) {
  const calPct = Math.min(
    100,
    Math.round((state.caloriesLogged * 100) / state.caloriesTarget)
  );

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border-2 border-[#111111] bg-[#FAF6EE] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-sm font-extrabold">
            <Utensils className="h-4 w-4" />
            Today&apos;s Intake ({state.mealsLoggedCount} meals)
          </span>
          <span className="text-xs sm:text-sm font-extrabold tabular-nums">
            {state.caloriesLogged} / {state.caloriesTarget} kcal ·{" "}
            {state.proteinGrams}g protein
          </span>
        </div>
        <StripedProgressBar valuePct={calPct} />
        <div className="flex flex-wrap gap-2 pt-1">
          <Button type="button" variant="primary" size="sm" onClick={onLogSampleMeal}>
            + Log Dal &amp; Rice Bowl (+480 kcal)
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={state.ingredientsSentToRation}
            onClick={onSendIngredientsToRation}
          >
            {state.ingredientsSentToRation
              ? "Sent Ingredients to Ration ✓"
              : "Send Missing Ingredients to Ration"}
          </Button>
        </div>
      </div>
      {state.ingredientsSentToRation ? (
        <StatusBanner
          tone="success"
          message="Added Paneer 200g (₹95) from Meal Planner directly into Step 5 Monthly Ration!"
        />
      ) : null}
    </div>
  );
}

export function DemoAiGateModule({
  state,
  onTriggerDraft,
  onConfirmDraft,
  onDiscardDraft,
}: {
  state: DemoSandboxState;
  onTriggerDraft: () => void;
  onConfirmDraft: () => void;
  onDiscardDraft: () => void;
}) {
  return (
    <div className="space-y-3">
      <div className="rounded-2xl border-2 border-[#111111] bg-[#FAF6EE] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-sm font-extrabold">
            <Sparkles className="h-4 w-4 text-[#9723C9]" />
            Optional BYOK Prompt
          </span>
          <Badge tone="lavender">Zero Auto-Writes</Badge>
        </div>
        <p className="rounded-xl border border-[#111111] bg-[#FFFDF7] px-3 py-2 text-xs sm:text-sm font-medium italic text-[#111111]">
          &ldquo;Log ₹400 pharmacy expense from my Primary UPI wallet.&rdquo;
        </p>

        {state.aiDraftState === "idle" || state.aiDraftState === "discarded" ? (
          <Button type="button" variant="primary" size="sm" onClick={onTriggerDraft}>
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Simulate AI Draft Proposal
          </Button>
        ) : null}

        {state.aiDraftState === "pending" ? (
          <div className="rounded-2xl border-2 border-[#111111] bg-[#FDFD96] p-3.5 space-y-3">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#111111]">
              Pending Confirmation — Review Before Writing
            </p>
            <p className="text-xs sm:text-sm font-semibold">
              Action: <strong>Create Actual Expense</strong> ·{" "}
              <strong>₹400.00</strong> · Pharmacy · Primary UPI
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={onConfirmDraft}
              >
                Confirm Draft &amp; Log ₹400
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={onDiscardDraft}
              >
                Discard
              </Button>
            </div>
          </div>
        ) : null}

        {state.aiDraftState === "confirmed" ? (
          <StatusBanner
            tone="success"
            message="Confirmed! ₹400.00 Pharmacy expense added to Finance ledger cleanly."
          />
        ) : null}

        {state.aiDraftState === "discarded" ? (
          <StatusBanner
            tone="info"
            message="Discarded AI draft — zero changes were written to your workspace."
          />
        ) : null}
      </div>
    </div>
  );
}

export function DemoOfflineModule({
  state,
  onToggleOffline,
  onQueueOfflineTask,
  onReconnectAndSync,
}: {
  state: DemoSandboxState;
  onToggleOffline: () => void;
  onQueueOfflineTask: () => void;
  onReconnectAndSync: () => void;
}) {
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border-2 border-[#111111] bg-[#FAF6EE] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-sm font-extrabold">
            {state.isOfflineSimulated ? (
              <WifiOff className="h-4 w-4 text-[#FF6B6B]" />
            ) : (
              <Wifi className="h-4 w-4 text-[#111111]" />
            )}
            Connection: {state.isOfflineSimulated ? "Offline (IndexedDB Queue)" : "Online"}
          </span>
          <Badge tone={state.isOfflineSimulated ? "lemon" : "mint"}>
            {state.offlineQueuedItems.length} queued
          </Badge>
        </div>

        <div className="flex flex-wrap gap-2">
          {!state.isOfflineSimulated ? (
            <Button type="button" variant="secondary" size="sm" onClick={onToggleOffline}>
              1. Simulate Going Offline
            </Button>
          ) : (
            <>
              <Button type="button" variant="primary" size="sm" onClick={onQueueOfflineTask}>
                2. Save Offline Task Draft
              </Button>
              <Button type="button" variant="secondary" size="sm" onClick={onReconnectAndSync}>
                3. Go Online &amp; Auto-Sync
              </Button>
            </>
          )}
        </div>

        {state.offlineQueuedItems.length > 0 ? (
          <div className="rounded-xl border-2 border-[#111111] bg-[#FDFD96] px-3 py-2 text-xs font-bold">
            Queued in IndexedDB: {state.offlineQueuedItems.join(", ")}
          </div>
        ) : null}

        {state.offlineSyncedBanner ? (
          <StatusBanner tone="success" message={state.offlineSyncedBanner} />
        ) : null}
      </div>

      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 rounded-2xl border-2 border-[#111111] bg-[#F4D738] p-4 shadow-[3px_3px_0_#111111]">
        <div>
          <p className="text-base font-extrabold text-[#111111]">
            Ready to launch your own NYXIE space?
          </p>
          <p className="text-xs font-semibold text-[#111111]/85">
            Sign in with Google or create an email account in seconds.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          <Link
            href="/signup"
            className="inline-flex min-h-[44px] flex-1 sm:flex-initial items-center justify-center rounded-xl border-2 border-[#111111] bg-[#111111] px-4 text-xs sm:text-sm font-extrabold text-[#FFFDF7] hover:bg-[#FFFDF7] hover:text-[#111111]"
          >
            Create Free Account
          </Link>
          <Link
            href="/login"
            className="inline-flex min-h-[44px] flex-1 sm:flex-initial items-center justify-center rounded-xl border-2 border-[#111111] bg-[#FFFDF7] px-4 text-xs sm:text-sm font-extrabold text-[#111111] hover:bg-[#87CEEB]"
          >
            Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
