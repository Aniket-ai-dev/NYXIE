"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MotionConfig } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  LayoutGrid,
  Pause,
  Play,
  RotateCcw,
  ZoomIn,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  DEMO_STEPS,
  createInitialDemoState,
  type DemoSandboxState,
  type DemoStepId,
} from "./demo-data";
import {
  DemoAiGateModule,
  DemoCountdownModule,
  DemoFinanceModule,
  DemoHabitsGoalsModule,
  DemoNutritionModule,
  DemoOfflineModule,
  DemoOverviewModule,
  DemoRationModule,
  DemoRoutinesModule,
  DemoTimelineModule,
  DemoZoomFrame,
} from "./DemoFeatureModules";

export function DemoStudioClient({
  initialNowMs,
  isSignedIn,
}: {
  initialNowMs: number;
  isSignedIn: boolean;
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [zoomMode, setZoomMode] = useState(true);
  const [autoPlay, setAutoPlay] = useState(false);
  const [triedSteps, setTriedSteps] = useState<DemoStepId[]>([]);
  const [state, setState] = useState<DemoSandboxState>(() =>
    createInitialDemoState(initialNowMs)
  );
  const stickyDeckRef = useRef<HTMLDivElement | null>(null);
  const didNavigateRef = useRef(false);

  const activeSpec = DEMO_STEPS[activeIndex] ?? DEMO_STEPS[0]!;

  useEffect(() => {
    if (!didNavigateRef.current) {
      didNavigateRef.current = true;
      return;
    }
    if (!zoomMode) return;
    const spec = DEMO_STEPS[activeIndex];
    if (!spec) return;
    const targetEl = document.getElementById(`step-${spec.id}`);
    if (!targetEl) return;
    const deckHeight =
      stickyDeckRef.current?.getBoundingClientRect().height ?? 0;
    const targetTop =
      targetEl.getBoundingClientRect().top + window.scrollY - deckHeight - 16;
    if (typeof window.scrollTo === "function") {
      try {
        window.scrollTo({
          top: Math.max(0, targetTop),
          behavior: "smooth",
        });
      } catch {
        // JSDOM does not implement scrollTo options cleanly
      }
    }
  }, [activeIndex, zoomMode]);

  const markTried = useCallback((id: DemoStepId) => {
    setAutoPlay(false);
    setTriedSteps((prev) => (prev.includes(id) ? prev : [...prev, id]));
  }, []);

  const jumpToStep = useCallback((id: DemoStepId) => {
    const idx = DEMO_STEPS.findIndex((s) => s.id === id);
    if (idx >= 0) {
      setActiveIndex(idx);
    }
  }, []);

  useEffect(() => {
    if (!autoPlay) return;
    const timer = window.setInterval(() => {
      setActiveIndex((cur) => {
        if (cur >= DEMO_STEPS.length - 1) {
          setAutoPlay(false);
          return cur;
        }
        return cur + 1;
      });
    }, 5000);
    return () => window.clearInterval(timer);
  }, [autoPlay]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowRight") {
        setAutoPlay(false);
        setActiveIndex((i) => Math.min(DEMO_STEPS.length - 1, i + 1));
      } else if (e.key === "ArrowLeft") {
        setAutoPlay(false);
        setActiveIndex((i) => Math.max(0, i - 1));
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  function resetDemo() {
    setAutoPlay(false);
    setState(createInitialDemoState(initialNowMs));
    setTriedSteps([]);
    setActiveIndex(0);
    setZoomMode(true);
  }

  function addSandboxExpense(title: string, category: string, amountMinor: number) {
    setState((cur) => ({
      ...cur,
      walletBalanceMinor: Math.max(0, cur.walletBalanceMinor - amountMinor),
      budgetSpentMinor: cur.budgetSpentMinor + amountMinor,
      transactions: [
        {
          id: `tx-demo-${cur.transactions.length + 1}`,
          title,
          category,
          amountMinor,
          status: "actual",
          timeLabel: "Just now (Demo)",
        },
        ...cur.transactions,
      ],
    }));
  }

  const progressPct = Math.round(
    ((activeIndex + 1) * 100) / DEMO_STEPS.length
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="mx-auto w-full max-w-6xl px-3 pb-16 pt-4 sm:px-6">
        {/* Intro Hero Strip */}
        <div className="mb-4 flex flex-col gap-3 rounded-[24px] border-2 border-[#111111] bg-[#FFFDF7] p-4 sm:p-6 shadow-[4px_4px_0_#111111]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#111111] bg-[#F4D738] px-3 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-[#111111]">
                <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                Interactive Zoom Walkthrough
              </span>
              <h1 className="mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111111]">
                Learn how NYXIE works in 60 seconds
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-[#434343]">
                See how NYXIE (Your Daily Life Stack) connects household budgets, monthly rations, routines, habits, and optional AI in one live sandbox—no sign-up needed.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={isSignedIn ? "/dashboard" : "/signup"}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border-2 border-[#111111] bg-[#F4D738] px-4 text-xs sm:text-sm font-extrabold text-[#111111] shadow-[3px_3px_0_#111111] hover:bg-[#FFDB58] brutal-press"
              >
                {isSignedIn ? "Open My Dashboard" : "Get Started Free"}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={resetDemo}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border-2 border-[#111111] bg-[#FFFDF7] px-3.5 text-xs font-bold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#FDFD96] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset Demo
              </button>
            </div>
          </div>
        </div>

        {/* Sticky Walkthrough Control Deck */}
        <div
          ref={stickyDeckRef}
          className="sticky top-2 z-30 mb-6 space-y-2 rounded-[22px] border-2 border-[#111111] bg-[#FFFDF7]/95 p-2.5 sm:p-4 shadow-[4px_4px_0_#111111]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full border-2 border-[#111111] bg-[#111111] px-3 py-1 text-xs font-extrabold text-[#F4D738] tabular-nums">
                Step {activeIndex + 1} / {DEMO_STEPS.length}
              </span>
              <span className="text-xs sm:text-sm font-extrabold text-[#111111] truncate max-w-[200px] sm:max-w-xs">
                {activeSpec.shortLabel}
              </span>
              <span className="inline-flex items-center rounded-full border border-[#111111] bg-[#BAFCA2] px-2.5 py-0.5 text-[11px] font-extrabold text-[#111111] tabular-nums">
                {triedSteps.length}/{DEMO_STEPS.length} Tried
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setAutoPlay(false);
                  setActiveIndex((i) => Math.max(0, i - 1));
                }}
                disabled={activeIndex === 0}
                aria-label="Previous step"
                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border-2 border-[#111111] bg-[#FFFDF7] px-3 text-xs font-bold disabled:opacity-40 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Back
              </button>
              <button
                type="button"
                onClick={() => {
                  setAutoPlay(false);
                  setActiveIndex((i) =>
                    Math.min(DEMO_STEPS.length - 1, i + 1)
                  );
                }}
                disabled={activeIndex === DEMO_STEPS.length - 1}
                aria-label="Next step"
                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border-2 border-[#111111] bg-[#F4D738] px-3 text-xs font-extrabold shadow-[2px_2px_0_#111111] disabled:opacity-40 cursor-pointer"
              >
                Next
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoomMode(true);
                  setAutoPlay((p) => !p);
                }}
                className={cn(
                  "inline-flex min-h-[38px] items-center gap-1 rounded-xl border-2 border-[#111111] px-3 text-xs font-bold cursor-pointer",
                  autoPlay
                    ? "bg-[#FF7A5C] text-[#111111]"
                    : "bg-[#FFFDF7] text-[#111111] hover:bg-[#FDFD96]"
                )}
              >
                {autoPlay ? (
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {autoPlay ? "Pause" : "Auto-Play"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAutoPlay(false);
                  setZoomMode((z) => !z);
                }}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border-2 border-[#111111] bg-[#E3DFF2] px-3 text-xs font-bold text-[#111111] cursor-pointer hover:bg-[#C4A1FF]"
              >
                {zoomMode ? (
                  <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {zoomMode ? "Overview Grid" : "Zoom Focus"}
              </button>
            </div>
          </div>

          {/* Progress Track */}
          <div className="h-2 w-full overflow-hidden rounded-full border border-[#111111] bg-[#FAF6EE]">
            <div
              className="h-full bg-[#F4D738] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {/* Quick Jump Step Pills */}
          <div
            role="tablist"
            aria-label="Walkthrough steps"
            className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar"
          >
            {DEMO_STEPS.map((step, idx) => {
              const active = idx === activeIndex;
              const tried = triedSteps.includes(step.id);
              return (
                <button
                  key={step.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setAutoPlay(false);
                    setActiveIndex(idx);
                    setZoomMode(true);
                  }}
                  className={cn(
                    "inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-full border-2 border-[#111111] px-3 text-[11px] font-extrabold transition-colors cursor-pointer",
                    active
                      ? "bg-[#111111] text-[#F4D738]"
                      : tried
                        ? "bg-[#BAFCA2] text-[#111111]"
                        : "bg-[#FFFDF7] text-[#111111] hover:bg-[#FDFD96]"
                  )}
                >
                  <span>{step.stepNumber}.</span>
                  <span>{step.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Zooming Sandbox Modules Stage (padded to accommodate 2% spring zoom cleanly on 375px viewports) */}
        <div className="space-y-6 overflow-x-clip px-2 py-2 sm:px-4">
          {DEMO_STEPS.map((spec, idx) => {
            const isActive = idx === activeIndex;
            const isTried = triedSteps.includes(spec.id);
            const commonProps = {
              spec,
              isActive,
              zoomMode,
              isTried,
              canPrev: idx > 0,
              canNext: idx < DEMO_STEPS.length - 1,
              onSelectStep: () => {
                setAutoPlay(false);
                setActiveIndex(idx);
                setZoomMode(true);
              },
              onPrev: () => {
                setAutoPlay(false);
                setActiveIndex(Math.max(0, idx - 1));
              },
              onNext: () => {
                setAutoPlay(false);
                setActiveIndex(Math.min(DEMO_STEPS.length - 1, idx + 1));
              },
            };

            return (
              <DemoZoomFrame key={spec.id} {...commonProps}>
                {spec.id === "overview" ? (
                  <DemoOverviewModule
                    onJumpToStep={(id) => {
                      setZoomMode(true);
                      jumpToStep(id);
                    }}
                    onMarkTried={() => markTried("overview")}
                  />
                ) : null}

                {spec.id === "countdown" ? (
                  <DemoCountdownModule
                    state={state}
                    initialNowMs={initialNowMs}
                    onSelectDay={(day) => {
                      markTried("countdown");
                      setState((cur) => ({ ...cur, selectedDay: day }));
                    }}
                    onCompleteFocus={(note) => {
                      markTried("countdown");
                      setState((cur) => {
                        const completed = cur.focusQueue[0];
                        return {
                          ...cur,
                          focusQueue: cur.focusQueue.slice(1),
                          completedFocusCount: cur.completedFocusCount + 1,
                          lastCompletionNote:
                            note.trim() || completed?.title || "Completed focus item",
                          timelineItems: cur.timelineItems.map((item) =>
                            completed && item.sourceId === completed.sourceId
                              ? { ...item, status: "completed" }
                              : item
                          ),
                        };
                      });
                    }}
                  />
                ) : null}

                {spec.id === "timeline" ? (
                  <DemoTimelineModule
                    state={state}
                    onToggleItemDone={(itemId) => {
                      markTried("timeline");
                      setState((cur) => ({
                        ...cur,
                        timelineItems: cur.timelineItems.map((it) =>
                          it.id === itemId
                            ? {
                                ...it,
                                status:
                                  it.status === "completed"
                                    ? "pending"
                                    : "completed",
                              }
                            : it
                        ),
                      }));
                    }}
                  />
                ) : null}

                {spec.id === "finance" ? (
                  <DemoFinanceModule
                    state={state}
                    onLogSampleExpense={(title, amountMinor) => {
                      markTried("finance");
                      addSandboxExpense(title, "Everyday", amountMinor);
                    }}
                  />
                ) : null}

                {spec.id === "ration" ? (
                  <DemoRationModule
                    state={state}
                    onToggleRationItem={(itemId) => {
                      markTried("ration");
                      setState((cur) => ({
                        ...cur,
                        rationItems: cur.rationItems.map((r) =>
                          r.id === itemId ? { ...r, checked: !r.checked } : r
                        ),
                      }));
                    }}
                    onConfirmPurchase={() => {
                      markTried("ration");
                      const totalMinor = state.rationItems
                        .filter((r) => r.checked)
                        .reduce((acc, r) => acc + r.priceMinor, 0);
                      setState((cur) => ({
                        ...cur,
                        rationConfirmed: true,
                        walletBalanceMinor: Math.max(
                          0,
                          cur.walletBalanceMinor - totalMinor
                        ),
                        budgetSpentMinor: cur.budgetSpentMinor + totalMinor,
                        transactions: [
                          {
                            id: `tx-ration-${cur.transactions.length + 1}`,
                            title: "December Monthly Ration (Confirmed)",
                            category: "Groceries",
                            amountMinor: totalMinor,
                            status: "actual",
                            timeLabel: "From Ration Checkout",
                          },
                          ...cur.transactions,
                        ],
                      }));
                    }}
                  />
                ) : null}

                {spec.id === "routines" ? (
                  <DemoRoutinesModule
                    state={state}
                    onToggleStep={(stepId) => {
                      markTried("routines");
                      setState((cur) => ({
                        ...cur,
                        routineSteps: cur.routineSteps.map((s) =>
                          s.id === stepId ? { ...s, done: !s.done } : s
                        ),
                      }));
                    }}
                    onSnoozeReminder={() => {
                      markTried("routines");
                      setState((cur) => ({
                        ...cur,
                        reminderTimeLabel: "09:00 PM",
                        reminderSnoozed: true,
                      }));
                    }}
                  />
                ) : null}

                {spec.id === "habits-goals" ? (
                  <DemoHabitsGoalsModule
                    state={state}
                    onLogHabit={() => {
                      markTried("habits-goals");
                      setState((cur) =>
                        cur.habitLoggedToday
                          ? cur
                          : {
                              ...cur,
                              habitStreak: cur.habitStreak + 1,
                              habitLoggedToday: true,
                            }
                      );
                    }}
                    onAddGoalMilestone={() => {
                      markTried("habits-goals");
                      setState((cur) => ({
                        ...cur,
                        goalSavedMinor: Math.min(
                          cur.goalTargetMinor,
                          cur.goalSavedMinor + 250000
                        ),
                      }));
                    }}
                  />
                ) : null}

                {spec.id === "nutrition" ? (
                  <DemoNutritionModule
                    state={state}
                    onLogSampleMeal={() => {
                      markTried("nutrition");
                      setState((cur) => ({
                        ...cur,
                        caloriesLogged: cur.caloriesLogged + 480,
                        proteinGrams: cur.proteinGrams + 18,
                        mealsLoggedCount: cur.mealsLoggedCount + 1,
                      }));
                    }}
                    onSendIngredientsToRation={() => {
                      markTried("nutrition");
                      setState((cur) =>
                        cur.ingredientsSentToRation
                          ? cur
                          : {
                              ...cur,
                              ingredientsSentToRation: true,
                              rationItems: [
                                ...cur.rationItems,
                                {
                                  id: "ri-paneer",
                                  name: "Paneer (from Meal Plan)",
                                  qty: "200 g",
                                  priceMinor: 9500,
                                  checked: true,
                                },
                              ],
                            }
                      );
                    }}
                  />
                ) : null}

                {spec.id === "ai-gate" ? (
                  <DemoAiGateModule
                    state={state}
                    onTriggerDraft={() => {
                      markTried("ai-gate");
                      setState((cur) => ({ ...cur, aiDraftState: "pending" }));
                    }}
                    onConfirmDraft={() => {
                      markTried("ai-gate");
                      setState((cur) => ({
                        ...cur,
                        aiDraftState: "confirmed",
                        walletBalanceMinor: Math.max(
                          0,
                          cur.walletBalanceMinor - 40000
                        ),
                        budgetSpentMinor: cur.budgetSpentMinor + 40000,
                        transactions: [
                          {
                            id: `tx-ai-${cur.transactions.length + 1}`,
                            title: "Pharmacy (AI Confirmed)",
                            category: "Health",
                            amountMinor: 40000,
                            status: "actual",
                            timeLabel: "AI Confirmation Gate",
                          },
                          ...cur.transactions,
                        ],
                      }));
                    }}
                    onDiscardDraft={() => {
                      markTried("ai-gate");
                      setState((cur) => ({ ...cur, aiDraftState: "discarded" }));
                    }}
                  />
                ) : null}

                {spec.id === "offline-sync" ? (
                  <DemoOfflineModule
                    state={state}
                    onToggleOffline={() => {
                      markTried("offline-sync");
                      setState((cur) => ({
                        ...cur,
                        isOfflineSimulated: true,
                        offlineSyncedBanner: null,
                      }));
                    }}
                    onQueueOfflineTask={() => {
                      markTried("offline-sync");
                      setState((cur) => ({
                        ...cur,
                        offlineQueuedItems: [
                          ...cur.offlineQueuedItems,
                          `Offline Errand #${cur.offlineQueuedItems.length + 1}`,
                        ],
                      }));
                    }}
                    onReconnectAndSync={() => {
                      markTried("offline-sync");
                      setState((cur) => ({
                        ...cur,
                        isOfflineSimulated: false,
                        offlineSyncedBanner: `Synced ${Math.max(1, cur.offlineQueuedItems.length)} offline item(s) to your workspace cleanly.`,
                        offlineQueuedItems: [],
                      }));
                    }}
                  />
                ) : null}
              </DemoZoomFrame>
            );
          })}
        </div>
      </div>
    </MotionConfig>
  );
}
