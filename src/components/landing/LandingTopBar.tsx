"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { NyxeMiniBadge } from "@/components/landing/LandingArtwork";
import { BrutalBottomSheet } from "@/components/ui/primitives";
import { APP_CONFIG } from "@/lib/config";

const MODULE_LINKS = [
  { href: "/finance", label: "finance" },
  { href: "/ration", label: "ration" },
  { href: "/tasks", label: "tasks" },
  { href: "/habits", label: "habits" },
];

export function LandingTopBar({ isSignedIn }: { isSignedIn: boolean }) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <>
      <header className="w-full pt-3 sm:pt-4">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-8">
          {/* Left: Mini-Mascot Yellow Badge + NYXIE Wordmark */}
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 text-[#111111] hover:opacity-85 transition-opacity"
          >
            <NyxeMiniBadge />
            <span className="text-xl sm:text-2xl font-black tracking-tight">
              {APP_CONFIG.appName}
            </span>
            <span className="hidden md:inline-flex items-center rounded-full border border-[#111111] bg-[#FDFD96] px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-[#111111]">
              Daily Life Stack
            </span>
          </Link>

          {/* Right: Clean demo + menu trigger + dark pill CTA */}
          <div className="flex items-center gap-2 sm:gap-4 shrink-0">
            <Link
              href="/demo"
              className="min-h-[42px] inline-flex items-center px-1.5 sm:px-2 text-xs sm:text-base font-semibold text-[#111111] hover:underline decoration-2 decoration-[#F4D738] underline-offset-4"
            >
              demo
            </Link>
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              className="min-h-[42px] px-1.5 sm:px-2 text-xs sm:text-base font-semibold text-[#111111] hover:underline decoration-2 decoration-[#FF7A5C] underline-offset-4 cursor-pointer"
            >
              menu
            </button>
            <Link
              href={isSignedIn ? "/dashboard" : "/signup"}
              className="inline-flex min-h-[42px] items-center rounded-full border-2 border-[#111111] bg-[#111111] px-3.5 sm:px-6 text-xs sm:text-base font-bold text-[#FFFDF7] hover:bg-[#F4D738] hover:text-[#111111] transition-colors whitespace-nowrap"
            >
              {isSignedIn ? "open dashboard" : "get started"}
            </Link>
          </div>
        </div>
      </header>

      <BrutalBottomSheet
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        title="Navigate NYXIE"
      >
        <div className="space-y-4">
          <p className="text-xs font-semibold text-[#434343]">
            <strong>NYXIE</strong> — Your Daily Life Stack for money, monthly
            rations, routines, and habits.
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            {MODULE_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMenuOpen(false)}
                className="flex min-h-[44px] items-center justify-between rounded-xl border-2 border-[#111111] bg-[#FAF6EE] px-3.5 text-sm font-bold capitalize text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#FDFD96]"
              >
                <span>{link.label}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ))}
          </div>

          <Link
            href="/demo"
            onClick={() => setMenuOpen(false)}
            className="flex min-h-[46px] items-center justify-between rounded-xl border-2 border-[#111111] bg-[#DAF5F0] px-3.5 text-sm font-extrabold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#87CEEB]"
          >
            <span>Interactive Zoom Demo (How It Works)</span>
            <ArrowRight className="h-4 w-4" />
          </Link>

          <div className="grid gap-2.5 pt-2 border-t-2 border-[#111111]/15 sm:grid-cols-2">
            <Link
              href={isSignedIn ? "/dashboard" : "/signup"}
              onClick={() => setMenuOpen(false)}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border-2 border-[#111111] bg-[#F4D738] px-4 text-sm font-extrabold text-[#111111] shadow-[3px_3px_0_#111111]"
            >
              {isSignedIn ? "Open Dashboard" : "Create Free Account"}
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href={isSignedIn ? "/settings" : "/login"}
              onClick={() => setMenuOpen(false)}
              className="inline-flex min-h-[46px] items-center justify-center rounded-xl border-2 border-[#111111] bg-[#87CEEB] px-4 text-sm font-extrabold text-[#111111] shadow-[3px_3px_0_#111111]"
            >
              {isSignedIn ? "Settings" : "Sign In"}
            </Link>
          </div>
        </div>
      </BrutalBottomSheet>
    </>
  );
}
