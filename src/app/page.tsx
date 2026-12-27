import Link from "next/link";
import { ArrowRight } from "lucide-react";
import {
  BrushWordDailyHabits,
  BrushWordLife,
  HandDrawnCircleLoop,
  HandDrawnMultiUnderline,
  NyxePortalMascot,
} from "@/components/landing/LandingArtwork";
import { LandingTopBar } from "@/components/landing/LandingTopBar";
import { APP_CONFIG } from "@/lib/config";
import { getAuthenticatedUser } from "@/services/auth/session";

export const dynamic = "force-dynamic";

export default async function LandingPage() {
  const user = await getAuthenticatedUser();
  const isSignedIn = Boolean(user);

  return (
    <div className="h-[100dvh] max-h-[100dvh] w-full overflow-hidden obsidian-shell text-[#111111] flex flex-col">
      {/* Top Strip: Mini Mascot + NYXIE left, menu + pill CTA right */}
      <div className="shrink-0">
        <LandingTopBar isSignedIn={isSignedIn} />
      </div>

      {/* Large-Scale Non-Scrollable Single-Screen Hero Composition */}
      <main className="mx-auto flex min-h-0 flex-1 w-full max-w-[1360px] flex-col items-center justify-evenly px-4 pb-3 pt-1 sm:px-8 sm:pb-5">
        {/* Stacked Mixed-Typography Headline */}
        <h1 className="flex flex-col items-center text-center text-[#111111]">
          <span className="sr-only">
            We organize your life, so money, rations and daily habits become
            effortless.
          </span>

          {/* Eyebrow 1 with Coral Oval Loop around ORGANIZE */}
          <span
            aria-hidden="true"
            className="text-[clamp(0.9rem,min(3.4vw,2.3vh),1.55rem)] font-black uppercase tracking-[0.06em]"
          >
            WE{" "}
            <span className="relative inline-block mx-1.5 px-2 sm:px-3">
              ORGANIZE
              <HandDrawnCircleLoop />
            </span>{" "}
            YOUR
          </span>

          {/* Giant Coral Brush LIFE, */}
          <span aria-hidden="true" className="mt-1">
            <BrushWordLife />
          </span>

          {/* Eyebrow 2 */}
          <span
            aria-hidden="true"
            className="mt-1 text-[clamp(0.9rem,min(3.4vw,2.3vh),1.55rem)] font-black uppercase tracking-[0.06em]"
          >
            SO MONEY, RATIONS &amp;
          </span>

          {/* Giant Black Marker DAILY HABITS */}
          <span aria-hidden="true" className="mt-1">
            <BrushWordDailyHabits />
          </span>

          {/* Wide Bold BECOME EFFORTLESS + Multi-Stroke Underline */}
          <span
            aria-hidden="true"
            className="mt-1 flex flex-col items-center text-[clamp(0.9rem,min(3.4vw,2.3vh),1.55rem)] font-black uppercase tracking-[0.08em] leading-tight"
          >
            <span>BECOME EFFORTLESS</span>
            <HandDrawnMultiUnderline className="mt-0.5" />
          </span>
        </h1>

        {/* Centerpiece Large NYXIE Mascot emerging from ground portal */}
        <NyxePortalMascot />

        {/* Subtitle + Dual Rounded-Full Neo-Brutalist Pill CTAs */}
        <div className="flex flex-col items-center text-center space-y-2.5 sm:space-y-3.5 shrink-0">
          <p className="max-w-2xl text-[clamp(0.8rem,min(2.4vw,1.8vh),1.1rem)] font-medium text-[#434343] leading-snug">
            <span className="font-extrabold text-[#111111]">
              {APP_CONFIG.appName} — Your Daily Life Stack.
            </span>{" "}
            Replace 5 messy apps with one manual-first, offline-ready hub for
            household budgets, monthly rations, routines, and habits.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4">
            <Link
              href={isSignedIn ? "/dashboard" : "/signup"}
              className="inline-flex min-h-[44px] sm:min-h-[50px] items-center gap-2 rounded-full border-2 border-[#111111] bg-[#F4D738] px-6 sm:px-8 text-sm sm:text-base font-extrabold text-[#111111] shadow-[3px_3px_0_#111111] hover:bg-[#FFDB58] brutal-press"
            >
              {isSignedIn ? "Open NYXIE Dashboard" : "Get Started Free"}
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href={isSignedIn ? "/finance" : "/login"}
              className="inline-flex min-h-[44px] sm:min-h-[50px] items-center rounded-full border-2 border-[#111111] bg-[#FFFDF7] px-6 sm:px-7 text-sm sm:text-base font-bold text-[#111111] shadow-[3px_3px_0_#111111] hover:bg-[#87CEEB] brutal-press"
            >
              {isSignedIn ? "Personal Finance" : "Sign In"}
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
