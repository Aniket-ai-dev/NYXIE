"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Sparkles,
  X,
} from "lucide-react";
import { NyxeMiniBadge } from "@/components/ui/neo-artwork";
import type { EnabledModulesMap } from "@/types/database";
import { NyxeCoachMascot } from "./NyxeCoachMascot";
import { filterMascotSteps, type MascotFeatureStep } from "./walkthrough-steps";

type WalkthroughPhase = "idle" | "welcome" | "calm" | "guiding";

const SESSION_DONE_PREFIX = "nyxe_welcome_tour_done:";
const SESSION_ACTIVE_PREFIX = "nyxe_welcome_tour_state:";

interface MascotWalkthroughContextValue {
  phase: WalkthroughPhase;
  setPhase: React.Dispatch<React.SetStateAction<WalkthroughPhase>>;
  stepIdx: number;
  steps: MascotFeatureStep[];
  activeStep: MascotFeatureStep | undefined;
  minimized: boolean;
  setMinimized: React.Dispatch<React.SetStateAction<boolean>>;
  bannerInView: boolean;
  setBannerNode: (node: HTMLDivElement | null) => void;
  scrollToBanner: () => void;
  displayName: string;
  saveSessionState: (nextPhase: WalkthroughPhase, nextIdx: number) => void;
  handleDismissSkip: () => void;
  handleStartGuiding: () => void;
  goToStep: (nextIdx: number) => void;
  handleFinishTour: () => void;
}

const MascotWalkthroughContext =
  createContext<MascotWalkthroughContextValue | null>(null);

export function MascotWalkthroughProvider({
  userId,
  displayName,
  enabledModules,
  welcomeTourCompleted,
  children,
}: {
  userId: string;
  displayName: string;
  enabledModules: EnabledModulesMap;
  welcomeTourCompleted: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [phase, setPhase] = useState<WalkthroughPhase>("idle");
  const [stepIdx, setStepIdx] = useState(0);
  const [minimized, setMinimized] = useState(false);
  const [bannerNode, setBannerNode] = useState<HTMLDivElement | null>(null);
  const [bannerInView, setBannerInView] = useState(true);

  const steps = useMemo(
    () => filterMascotSteps(enabledModules),
    [enabledModules]
  );

  const saveSessionState = useCallback(
    (nextPhase: WalkthroughPhase, nextIdx: number) => {
      try {
        const activeKey = `${SESSION_ACTIVE_PREFIX}${userId}`;
        if (nextPhase === "idle") {
          sessionStorage.removeItem(activeKey);
        } else {
          sessionStorage.setItem(
            activeKey,
            JSON.stringify({ phase: nextPhase, stepIdx: nextIdx })
          );
        }
      } catch {
        // Ignore restricted sessionStorage contexts
      }
    },
    [userId]
  );

  const persistTourCompleted = useCallback(async () => {
    try {
      sessionStorage.setItem(`${SESSION_DONE_PREFIX}${userId}`, "1");
      sessionStorage.removeItem(`${SESSION_ACTIVE_PREFIX}${userId}`);
    } catch {
      // Ignore storage errors
    }

    try {
      await fetch("/api/profile/welcome-tour", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ completed: true }),
      });
    } catch {
      // Best-effort server persistence
    }
  }, [userId]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("tour") === "1") {
      const timer = window.setTimeout(() => {
        setPhase("welcome");
        setStepIdx(0);
        setMinimized(false);
        saveSessionState("welcome", 0);
      }, 30);
      return () => window.clearTimeout(timer);
    }

    try {
      const activeRaw = sessionStorage.getItem(
        `${SESSION_ACTIVE_PREFIX}${userId}`
      );
      if (activeRaw) {
        const parsed = JSON.parse(activeRaw) as {
          phase?: WalkthroughPhase;
          stepIdx?: number;
        };
        if (parsed.phase && parsed.phase !== "idle") {
          const timer = window.setTimeout(() => {
            setPhase(parsed.phase ?? "welcome");
            setStepIdx(
              Math.max(0, Math.min(steps.length - 1, parsed.stepIdx ?? 0))
            );
          }, 30);
          return () => window.clearTimeout(timer);
        }
      }

      const doneInTab =
        sessionStorage.getItem(`${SESSION_DONE_PREFIX}${userId}`) === "1";
      if (!welcomeTourCompleted && !doneInTab) {
        const timer = window.setTimeout(() => {
          setPhase("welcome");
          setStepIdx(0);
          setMinimized(false);
          saveSessionState("welcome", 0);
        }, 30);
        return () => window.clearTimeout(timer);
      }
    } catch {
      if (!welcomeTourCompleted) {
        const timer = window.setTimeout(() => {
          setPhase("welcome");
          setStepIdx(0);
        }, 30);
        return () => window.clearTimeout(timer);
      }
    }
    return undefined;
  }, [saveSessionState, steps.length, userId, welcomeTourCompleted]);

  useEffect(() => {
    function handleReplayTour() {
      try {
        sessionStorage.removeItem(`${SESSION_DONE_PREFIX}${userId}`);
      } catch {
        // Ignore storage errors
      }
      setPhase("welcome");
      setStepIdx(0);
      setMinimized(false);
      saveSessionState("welcome", 0);
    }
    window.addEventListener("nyxe:start-tour", handleReplayTour);
    return () => window.removeEventListener("nyxe:start-tour", handleReplayTour);
  }, [saveSessionState, userId]);

  // Track whether the in-flow banner is visible inside the viewport
  useEffect(() => {
    if (
      phase !== "guiding" ||
      !bannerNode ||
      typeof IntersectionObserver === "undefined"
    ) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setBannerInView(entry.isIntersecting);
        }
      },
      { threshold: 0.15 }
    );
    observer.observe(bannerNode);
    return () => observer.disconnect();
  }, [bannerNode, phase]);

  const activeStep = steps[stepIdx] ?? steps[0];

  // Navigate cleanly across routes and highlight the target without covering it
  useEffect(() => {
    if (phase !== "guiding" || !activeStep) return;

    if (pathname !== activeStep.href) {
      router.push(activeStep.href);
      return;
    }

    let highlightedEl: HTMLElement | null = null;
    let attempts = 0;

    function attachHighlight(): boolean {
      if (!activeStep) return false;
      const el = document.querySelector<HTMLElement>(activeStep.targetSelector);
      if (!el) return false;
      highlightedEl = el;
      el.classList.add("nyxe-tour-spotlight");

      const rect = el.getBoundingClientRect();
      const belowFold = rect.top > window.innerHeight * 0.78;
      const aboveFold = rect.bottom < 72;
      if (belowFold || aboveFold) {
        el.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
      }
      return true;
    }

    let pollId: number | undefined;
    if (!attachHighlight()) {
      pollId = window.setInterval(() => {
        attempts += 1;
        if (attachHighlight() || attempts >= 15) {
          if (pollId !== undefined) window.clearInterval(pollId);
        }
      }, 120);
    }

    return () => {
      if (pollId !== undefined) window.clearInterval(pollId);
      if (highlightedEl) {
        highlightedEl.classList.remove("nyxe-tour-spotlight");
      }
    };
  }, [activeStep, pathname, phase, router]);

  const scrollToBanner = useCallback(() => {
    if (bannerNode) {
      bannerNode.scrollIntoView?.({ behavior: "smooth", block: "start" });
      return;
    }
    try {
      window.scrollTo?.({ top: 0, behavior: "smooth" });
    } catch {
      // Ignore in JSDOM
    }
  }, [bannerNode]);

  const handleDismissSkip = useCallback(() => {
    setPhase("idle");
    setBannerInView(true);
    saveSessionState("idle", 0);
    void persistTourCompleted();
  }, [persistTourCompleted, saveSessionState]);

  const handleStartGuiding = useCallback(() => {
    setPhase("guiding");
    setStepIdx(0);
    setMinimized(false);
    setBannerInView(true);
    saveSessionState("guiding", 0);
    const first = steps[0];
    if (first && pathname !== first.href) {
      router.push(first.href);
    }
  }, [pathname, router, saveSessionState, steps]);

  const goToStep = useCallback(
    (nextIdx: number) => {
      const clamped = Math.max(0, Math.min(steps.length - 1, nextIdx));
      setStepIdx(clamped);
      setMinimized(false);
      saveSessionState("guiding", clamped);
    },
    [saveSessionState, steps.length]
  );

  const handleFinishTour = useCallback(() => {
    setPhase("idle");
    setBannerInView(true);
    saveSessionState("idle", 0);
    void persistTourCompleted();
    if (pathname !== "/dashboard") {
      router.push("/dashboard");
    }
  }, [pathname, persistTourCompleted, router, saveSessionState]);

  const value = useMemo<MascotWalkthroughContextValue>(
    () => ({
      phase,
      setPhase,
      stepIdx,
      steps,
      activeStep,
      minimized,
      setMinimized,
      bannerInView,
      setBannerNode,
      scrollToBanner,
      displayName,
      saveSessionState,
      handleDismissSkip,
      handleStartGuiding,
      goToStep,
      handleFinishTour,
    }),
    [
      activeStep,
      bannerInView,
      displayName,
      goToStep,
      handleDismissSkip,
      handleFinishTour,
      handleStartGuiding,
      minimized,
      phase,
      saveSessionState,
      scrollToBanner,
      stepIdx,
      steps,
    ]
  );

  return (
    <MascotWalkthroughContext.Provider value={value}>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </MascotWalkthroughContext.Provider>
  );
}

function useMascotWalkthrough() {
  return useContext(MascotWalkthroughContext);
}

/**
 * Non-blocking in-flow Mascot Coach banner placed inside `<main>` above page content
 * so zero underlying forms, inputs, or cards are ever obscured.
 */
export function MascotWalkthroughBanner() {
  const ctx = useMascotWalkthrough();
  if (!ctx || ctx.phase !== "guiding" || !ctx.activeStep) return null;

  const {
    stepIdx,
    steps,
    activeStep,
    minimized,
    setMinimized,
    setBannerNode,
    goToStep,
    handleDismissSkip,
    handleFinishTour,
  } = ctx;

  if (minimized) {
    return (
      <div
        ref={setBannerNode}
        role="region"
        aria-label={`Mascot Walkthrough Step ${stepIdx + 1} of ${steps.length}: ${activeStep.title}`}
        className="flex flex-wrap items-center justify-between gap-2 rounded-[18px] border-2 border-[#111111] bg-[#FDFD96] px-3.5 py-2 text-[#111111] shadow-[3px_3px_0_#111111]"
      >
        <div className="flex items-center gap-2 min-w-0">
          <NyxeMiniBadge className="h-7 w-7 sm:h-7 sm:w-7" />
          <span className="text-xs font-extrabold truncate">
            Step {stepIdx + 1}/{steps.length}: {activeStep.title}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setMinimized(false)}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border-2 border-[#111111] bg-[#FFFDF7] px-2.5 text-xs font-extrabold cursor-pointer hover:bg-[#F4D738]"
          >
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            Expand Mascot Guide
          </button>
          {stepIdx < steps.length - 1 ? (
            <button
              type="button"
              onClick={() => goToStep(stepIdx + 1)}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border-2 border-[#111111] bg-[#F4D738] px-2.5 text-xs font-extrabold cursor-pointer"
            >
              Next
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={handleDismissSkip}
            aria-label="Skip mascot walkthrough"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border-2 border-[#111111] bg-[#FFFDF7] hover:bg-[#FF7A5C] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <motion.section
      ref={setBannerNode}
      role="region"
      aria-label={`Mascot Walkthrough Step ${stepIdx + 1} of ${steps.length}: ${activeStep.title}`}
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16 }}
      className="rounded-[22px] border-2 border-[#111111] bg-[#FFFDF7] p-3.5 sm:p-4 text-[#111111] shadow-[4px_4px_0_#111111]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b-2 border-[#111111]/10">
        <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#111111] bg-[#F4D738] px-3 py-0.5 text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider">
          Step {stepIdx + 1} / {steps.length} · {activeStep.badgeLabel}
        </span>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setMinimized(true)}
            aria-label="Minimize mascot guide"
            className="inline-flex h-8 items-center gap-1 rounded-xl border-2 border-[#111111] bg-[#FAF6EE] px-2.5 text-[11px] font-bold hover:bg-[#FDFD96] cursor-pointer"
          >
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Hide Tips</span>
          </button>
          <button
            type="button"
            onClick={handleDismissSkip}
            aria-label="Skip mascot walkthrough"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border-2 border-[#111111] bg-[#FAF6EE] hover:bg-[#FF7A5C] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="mt-3 flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <NyxeCoachMascot pose={activeStep.pose} size="sm" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <h3 className="text-sm sm:text-base font-extrabold tracking-tight leading-snug">
              {activeStep.title}
            </h3>
            <p className="text-xs sm:text-sm leading-relaxed text-[#434343]">
              {activeStep.mascotSays}
            </p>
            <p className="rounded-xl border border-[#111111] bg-[#FDFD96]/80 px-2.5 py-1.5 text-xs font-semibold text-[#111111]">
              <strong className="uppercase tracking-wide text-[10px] mr-1.5">
                Try it below:
              </strong>
              {activeStep.tryHereTip}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0 sm:pl-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={stepIdx === 0}
              onClick={() => goToStep(stepIdx - 1)}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border-2 border-[#111111] bg-[#FFFDF7] px-3 text-xs font-bold disabled:opacity-40 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back
            </button>
            {stepIdx < steps.length - 1 ? (
              <button
                type="button"
                onClick={() => goToStep(stepIdx + 1)}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border-2 border-[#111111] bg-[#F4D738] px-3.5 text-xs font-extrabold shadow-[2px_2px_0_#111111] hover:bg-[#FFDB58] cursor-pointer"
              >
                Next Feature
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFinishTour}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border-2 border-[#111111] bg-[#BAFCA2] px-3.5 text-xs font-extrabold shadow-[2px_2px_0_#111111] hover:bg-[#90EE90] cursor-pointer"
              >
                <Check className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
                Finish Tour
              </button>
            )}
          </div>
          <Link
            href="/demo"
            onClick={handleDismissSkip}
            className="text-[11px] font-extrabold underline decoration-2 decoration-[#87CEEB] underline-offset-4 hover:opacity-75"
          >
            Open Sandbox /demo
          </Link>
        </div>
      </div>
    </motion.section>
  );
}

/**
 * Renders Beats 1 & 2 centered spotlight welcome modal, plus a slim 1-line floating
 * navigation pill ONLY when the user scrolls down past the inline banner.
 */
export function MascotWalkthroughOverlay() {
  const ctx = useMascotWalkthrough();
  const phase = ctx?.phase ?? "idle";
  const handleDismissSkipRef = React.useRef<() => void>(() => {});
  const previousFocusRef = React.useRef<HTMLElement | null>(null);
  const dialogRef = React.useRef<HTMLElement | null>(null);

  useEffect(() => {
    handleDismissSkipRef.current = ctx?.handleDismissSkip ?? (() => {});
  }, [ctx?.handleDismissSkip]);

  useEffect(() => {
    if (phase !== "welcome" && phase !== "calm") return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const rafId = window.requestAnimationFrame(() => {
      const btn = dialogRef.current?.querySelector<HTMLElement>(
        "button:not([disabled])"
      );
      btn?.focus();
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        handleDismissSkipRef.current();
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (!focusables.length) return;
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKeyDown);
      if (previousFocusRef.current?.isConnected) {
        previousFocusRef.current.focus();
      }
    };
  }, [phase]);

  if (!ctx || phase === "idle") return null;

  const {
    setPhase,
    stepIdx,
    steps,
    bannerInView,
    scrollToBanner,
    displayName,
    saveSessionState,
    handleDismissSkip,
    handleStartGuiding,
    goToStep,
    handleFinishTour,
  } = ctx;

  const firstName = (displayName || "there").split(" ")[0] || "there";

  return (
    <>
      <AnimatePresence mode="wait">
        {phase === "welcome" || phase === "calm" ? (
          <motion.div
            key={phase}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          >
            <motion.section
              ref={dialogRef}
              role="dialog"
              aria-modal="true"
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  handleDismissSkipRef.current();
                }
              }}
              aria-label={
                phase === "welcome"
                  ? "Welcome to NYXIE"
                  : "Let's make your life a little organized and less stressful"
              }
              initial={{ scale: 0.92, y: 16, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.95, y: -8, opacity: 0 }}
              transition={{ type: "spring", stiffness: 260, damping: 22 }}
              className="relative w-full max-w-lg rounded-[28px] border-2 border-[#111111] bg-[#FFFDF7] p-6 sm:p-8 text-center text-[#111111] shadow-[7px_7px_0_#111111]"
            >
              <button
                type="button"
                onClick={handleDismissSkip}
                aria-label="Skip walkthrough"
                className="absolute right-4 top-4 inline-flex h-9 w-9 items-center justify-center rounded-xl border-2 border-[#111111] bg-[#FAF6EE] text-[#111111] hover:bg-[#FF7A5C] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>

              <div className="mx-auto flex justify-center">
                <NyxeCoachMascot
                  pose={phase === "welcome" ? "wave" : "calm"}
                  size="lg"
                />
              </div>

              {phase === "welcome" ? (
                <div className="mt-4 space-y-3">
                  <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#111111] bg-[#BAFCA2] px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Hi {firstName}!
                  </span>
                  <h2 className="text-3xl sm:text-4xl font-black tracking-tight">
                    Welcome to NYXIE
                  </h2>
                  <p className="mx-auto max-w-md text-sm sm:text-base font-medium text-[#434343]">
                    I&apos;m your NYXIE mascot companion—ready to show you around
                    your new personal space.
                  </p>
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-3">
                    <button
                      type="button"
                      onClick={() => {
                        setPhase("calm");
                        saveSessionState("calm", 0);
                      }}
                      className="inline-flex min-h-[46px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl border-2 border-[#111111] bg-[#F4D738] px-6 text-sm font-extrabold text-[#111111] shadow-[3px_3px_0_#111111] hover:bg-[#FFDB58] brutal-press cursor-pointer"
                    >
                      Continue
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={handleDismissSkip}
                      className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl border-2 border-[#111111] bg-[#FAF6EE] px-5 text-sm font-bold text-[#111111] hover:bg-[#E3DFF2] cursor-pointer"
                    >
                      Skip Tour
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#111111] bg-[#87CEEB] px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider">
                    One Calm Workspace
                  </span>
                  <h2 className="text-2xl sm:text-3xl font-black tracking-tight leading-tight">
                    Let&apos;s make your life a little organized and less stressful.
                  </h2>
                  <p className="mx-auto max-w-md text-sm sm:text-base font-medium text-[#434343]">
                    Follow me step-by-step across every enabled module—I&apos;ll
                    explain how each feature works and help you get your first
                    items set up effortlessly.
                  </p>
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-3">
                    <button
                      type="button"
                      onClick={handleStartGuiding}
                      className="inline-flex min-h-[46px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl border-2 border-[#111111] bg-[#F4D738] px-6 text-sm font-extrabold text-[#111111] shadow-[3px_3px_0_#111111] hover:bg-[#FFDB58] brutal-press cursor-pointer"
                    >
                      Start Mascot Tour
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPhase("welcome");
                        saveSessionState("welcome", 0);
                      }}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border-2 border-[#111111] bg-[#FFFDF7] px-4 text-sm font-bold text-[#111111] cursor-pointer"
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                      Back
                    </button>
                    <button
                      type="button"
                      onClick={handleDismissSkip}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-xl px-3 text-xs font-extrabold underline text-[#434343] hover:text-[#111111] cursor-pointer"
                    >
                      Skip for now
                    </button>
                  </div>
                </div>
              )}
            </motion.section>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Slim 1-line floating nav pill only when user scrolls down past the inline banner */}
      {phase === "guiding" && !bannerInView ? (
        <div
          aria-label="Compact tour controls"
          className="fixed left-3 right-20 bottom-[calc(6.1rem+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-sm items-center justify-between gap-1.5 rounded-full border-2 border-[#111111] bg-[#F4D738] px-2.5 py-1.5 text-[#111111] shadow-[3px_3px_0_#111111] lg:left-auto lg:right-24 lg:bottom-5"
        >
          <button
            type="button"
            onClick={scrollToBanner}
            className="inline-flex items-center gap-1.5 text-xs font-extrabold cursor-pointer pl-1"
            title="Scroll back to Mascot explanation"
          >
            <NyxeMiniBadge className="h-6 w-6 sm:h-6 sm:w-6" />
            <span className="tabular-nums">
              {stepIdx + 1}/{steps.length}
            </span>
            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={stepIdx === 0}
              onClick={() => goToStep(stepIdx - 1)}
              aria-label="Previous tour feature"
              className="inline-flex h-8 items-center rounded-full border border-[#111111] bg-[#FFFDF7] px-2.5 text-xs font-bold disabled:opacity-40 cursor-pointer"
            >
              Prev
            </button>
            {stepIdx < steps.length - 1 ? (
              <button
                type="button"
                onClick={() => goToStep(stepIdx + 1)}
                className="inline-flex h-8 items-center gap-1 rounded-full border border-[#111111] bg-[#111111] px-3 text-xs font-extrabold text-[#F4D738] cursor-pointer"
              >
                Next
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFinishTour}
                className="inline-flex h-8 items-center rounded-full border border-[#111111] bg-[#BAFCA2] px-3 text-xs font-extrabold cursor-pointer"
              >
                Finish
              </button>
            )}
            <button
              type="button"
              onClick={handleDismissSkip}
              aria-label="Skip mascot walkthrough"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#111111] bg-[#FFFDF7] hover:bg-[#FF7A5C] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
