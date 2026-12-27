"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export type AvatarPresetId =
  | "beanie"
  | "glasses"
  | "cap"
  | "curly"
  | "minimal"
  | "sprout";

export const AVATAR_PRESETS: Array<{ id: AvatarPresetId; label: string }> = [
  { id: "beanie", label: "Beanie Artist" },
  { id: "glasses", label: "Studio Thinker" },
  { id: "cap", label: "Forward Cap" },
  { id: "curly", label: "Creative Spark" },
  { id: "minimal", label: "Calm Focus" },
  { id: "sprout", label: "Botanical Zen" },
];

export function resolveAvatarPresetId(
  avatarUrl?: string | null,
  displayName?: string | null
): AvatarPresetId {
  if (avatarUrl && avatarUrl.startsWith("preset:")) {
    const raw = avatarUrl.slice("preset:".length) as AvatarPresetId;
    if (AVATAR_PRESETS.some((p) => p.id === raw)) return raw;
  }
  const seed = (displayName || "NYXIE")
    .split("")
    .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return AVATAR_PRESETS[seed % AVATAR_PRESETS.length]!.id;
}

function getExternalAvatarUrl(avatarUrl?: string | null): string | null {
  if (!avatarUrl) return null;
  const trimmed = avatarUrl.trim();
  if (!trimmed || trimmed.startsWith("preset:")) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function NeoAvatar({
  displayName,
  avatarUrl,
  size = "md",
  className,
}: {
  displayName?: string | null;
  avatarUrl?: string | null;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  const [failedAvatarUrl, setFailedAvatarUrl] = React.useState<string | null>(
    null
  );
  const externalUrl = getExternalAvatarUrl(avatarUrl);
  const showExternalImg = Boolean(
    externalUrl && failedAvatarUrl !== externalUrl
  );
  const preset = resolveAvatarPresetId(avatarUrl, displayName);
  const sizeClasses: Record<NonNullable<typeof size>, string> = {
    xs: "h-7 w-7",
    sm: "h-9 w-9",
    md: "h-11 w-11",
    lg: "h-16 w-16",
    xl: "h-24 w-24",
  };

  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#111111] bg-[#FFFDF7] text-[#111111] shadow-[2px_2px_0_#111111]",
        sizeClasses[size],
        className
      )}
    >
      {showExternalImg && externalUrl ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={externalUrl}
          alt={displayName ? `${displayName} avatar` : "User avatar"}
          referrerPolicy="no-referrer"
          onError={() => setFailedAvatarUrl(externalUrl)}
          className="h-full w-full object-cover"
        />
      ) : (
        <svg
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-full w-full"
          aria-hidden="true"
        >
        {/* Subtle cream backdrop ring */}
        <circle cx="32" cy="32" r="30" fill="#FFFDF7" />

        {preset === "beanie" ? (
          <g stroke="#111111" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            {/* Shoulders */}
            <path d="M16 58 C18 48, 25 45, 32 45 C39 45, 46 48, 48 58" fill="#E3DFF2" />
            {/* Curly side hair */}
            <circle cx="19" cy="35" r="4" fill="#FFFDF7" />
            <circle cx="45" cy="35" r="4" fill="#FFFDF7" />
            <circle cx="20" cy="40" r="3.5" fill="#FFFDF7" />
            <circle cx="44" cy="40" r="3.5" fill="#FFFDF7" />
            {/* Face */}
            <circle cx="32" cy="33" r="11" fill="#FFFDF7" />
            <circle cx="28" cy="33" r="1.2" fill="#111111" />
            <circle cx="36" cy="33" r="1.2" fill="#111111" />
            <path d="M29 38 Q32 40.5 35 38" />
            {/* Ribbed Beanie */}
            <path d="M21 27 C21 15, 43 15, 43 27 Z" fill="#F4D738" />
            <rect x="20" y="24" width="24" height="5" rx="2.5" fill="#FFFDF7" />
            <path d="M25 24 V29 M30 24 V29 M35 24 V29 M40 24 V29" strokeWidth="1.6" />
            <circle cx="32" cy="14" r="2.5" fill="#FFFDF7" />
          </g>
        ) : null}

        {preset === "glasses" ? (
          <g stroke="#111111" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M16 58 C18 48, 25 45, 32 45 C39 45, 46 48, 48 58" fill="#87CEEB" />
            <circle cx="32" cy="32" r="12" fill="#FFFDF7" />
            {/* Neat hair sweep */}
            <path d="M20 29 C21 18, 42 17, 44 29 C40 24, 28 24, 20 29 Z" fill="#111111" />
            {/* Round glasses */}
            <circle cx="27" cy="33" r="4.2" fill="#FFFDF7" />
            <circle cx="37" cy="33" r="4.2" fill="#FFFDF7" />
            <path d="M31.2 33 H32.8" />
            <circle cx="27" cy="33" r="1" fill="#111111" />
            <circle cx="37" cy="33" r="1" fill="#111111" />
            <path d="M29.5 39.5 Q32 41 34.5 39.5" />
          </g>
        ) : null}

        {preset === "cap" ? (
          <g stroke="#111111" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M16 58 C18 48, 25 45, 32 45 C39 45, 46 48, 48 58" fill="#BAFCA2" />
            <circle cx="32" cy="33" r="11.5" fill="#FFFDF7" />
            {/* Cap crown + brim */}
            <path d="M20 28 C21 17, 43 17, 44 28 Z" fill="#FF7A5C" />
            <path d="M19 28 H48 C48 25, 43 24, 38 25" fill="#FFFDF7" />
            <circle cx="28" cy="34" r="1.2" fill="#111111" />
            <circle cx="36" cy="34" r="1.2" fill="#111111" />
            <path d="M28.5 39 Q32 42 35.5 39" />
          </g>
        ) : null}

        {preset === "curly" ? (
          <g stroke="#111111" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M16 58 C18 48, 25 45, 32 45 C39 45, 46 48, 48 58" fill="#FFB2EF" />
            {/* Top bun */}
            <circle cx="32" cy="15" r="5" fill="#C4A1FF" />
            <circle cx="32" cy="32" r="12" fill="#FFFDF7" />
            <path d="M21 28 C24 22, 40 22, 43 28" fill="#111111" />
            <circle cx="27.5" cy="33.5" r="1.2" fill="#111111" />
            <circle cx="36.5" cy="33.5" r="1.2" fill="#111111" />
            <path d="M29 39 Q32 41.5 35 39" />
            <circle cx="24" cy="36" r="1.8" fill="#FFC0CB" stroke="none" />
            <circle cx="40" cy="36" r="1.8" fill="#FFC0CB" stroke="none" />
          </g>
        ) : null}

        {preset === "minimal" ? (
          <g stroke="#111111" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M16 58 C18 48, 25 45, 32 45 C39 45, 46 48, 48 58" fill="#69D2E7" />
            <circle cx="32" cy="32" r="12" fill="#FFFDF7" />
            <path d="M22 25 C25 18, 40 18, 42 26" />
            <path d="M26 32 Q28 30 30 32" />
            <path d="M34 32 Q36 30 38 32" />
            <path d="M28 38.5 Q32 41 36 38.5" />
          </g>
        ) : null}

        {preset === "sprout" ? (
          <g stroke="#111111" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            {/* Botanical citrus/fig-inspired emblem from mockup */}
            <circle cx="32" cy="32" r="17" fill="#DAF5F0" />
            <path d="M32 19 C40 24, 42 36, 32 44 C22 36, 24 24, 32 19 Z" fill="#BAFCA2" />
            <path d="M32 23 V42" />
            <path d="M32 30 L37 27" />
            <path d="M32 35 L27 32" />
          </g>
        ) : null}
        </svg>
      )}
    </span>
  );
}

export function HighlighterSwatch({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 96 34"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={cn("pointer-events-none select-none", className)}
    >
      <path
        d="M9 14.5C21 7.2 58 6.4 85 9.8C91.2 10.6 93.4 17.8 87.5 20.6C73 27.4 26 29.2 10.5 24.4C3.8 22.3 3.2 18.1 9 14.5Z"
        fill="#F4D738"
      />
      <path
        d="M14 21.5C32 17.5 64 17.8 81 21.8"
        stroke="#FDFD96"
        strokeWidth="4"
        strokeLinecap="round"
        opacity="0.7"
      />
    </svg>
  );
}

export function DifficultyStars({
  rating,
  max = 5,
  className,
}: {
  rating: number;
  max?: number;
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(max, Math.round(rating)));
  return (
    <div
      className={cn("inline-flex items-center gap-0.5", className)}
      aria-label={`Priority ${clamped} out of ${max} stars`}
    >
      {Array.from({ length: max }).map((_, idx) => {
        const filled = idx < clamped;
        return (
          <svg
            key={idx}
            viewBox="0 0 20 20"
            className="h-4 w-4 shrink-0"
            aria-hidden="true"
          >
            <path
              d="M10 1.8l2.45 5.1 5.6.75-4.1 3.9 1.02 5.55L10 14.4l-4.97 2.7 1.02-5.55-4.1-3.9 5.6-.75L10 1.8z"
              fill={filled ? "#F4D738" : "#FFFDF7"}
              stroke="#111111"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
          </svg>
        );
      })}
    </div>
  );
}

export function NyxeMiniBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "relative inline-flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#111111] bg-[#F4D738] shadow-[2px_2px_0_#111111]",
        className
      )}
    >
      <svg
        viewBox="0 0 44 44"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="h-full w-full"
      >
        {/* Mini coral mascot bust inside yellow circle */}
        <path
          d="M11 42 C12 24, 15 10, 22 10 C29 10, 32 24, 33 42 Z"
          fill="#FF7A5C"
          stroke="#111111"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <ellipse
          cx="19.5"
          cy="21"
          rx="2.1"
          ry="2.6"
          fill="#FFFDF7"
          stroke="#111111"
          strokeWidth="1.4"
        />
        <ellipse
          cx="24.5"
          cy="21"
          rx="2.1"
          ry="2.6"
          fill="#FFFDF7"
          stroke="#111111"
          strokeWidth="1.4"
        />
        <circle cx="19.5" cy="21.5" r="0.9" fill="#111111" />
        <circle cx="24.5" cy="21.5" r="0.9" fill="#111111" />
        <path
          d="M20.5 26.5 Q22 28 23.5 26.5"
          stroke="#111111"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        {/* Tiny waving arm */}
        <path
          d="M32 32 Q37 31 38 25"
          stroke="#111111"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle
          cx="38"
          cy="24"
          r="2.2"
          fill="#FFFDF7"
          stroke="#111111"
          strokeWidth="1.4"
        />
      </svg>
    </span>
  );
}

export function MemphisGeometricHeader({
  className,
}: {
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none relative h-28 w-full overflow-hidden select-none",
        className
      )}
    >
      {/* Top-left yellow grid block */}
      <div
        className="absolute left-2 top-2 h-14 w-20 border-2 border-[#111111] bg-[#FFDB58]"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(17,17,17,0.28) 1px, transparent 1px), linear-gradient(to bottom, rgba(17,17,17,0.28) 1px, transparent 1px)",
          backgroundSize: "10px 10px",
        }}
      />
      {/* Sky blue triangle */}
      <svg
        viewBox="0 0 60 50"
        className="absolute left-24 top-8 h-12 w-14"
      >
        <polygon points="30,4 56,46 4,46" fill="#87CEEB" stroke="#111111" strokeWidth="2.5" />
      </svg>
      {/* Mint green bounding box with corner handles */}
      <div className="absolute right-12 top-3 h-16 w-16 border-2 border-[#111111] bg-[#90EE90]">
        <span className="absolute -left-1.5 -top-1.5 h-2.5 w-2.5 border border-[#111111] bg-white" />
        <span className="absolute -right-1.5 -top-1.5 h-2.5 w-2.5 border border-[#111111] bg-white" />
        <span className="absolute -left-1.5 -bottom-1.5 h-2.5 w-2.5 border border-[#111111] bg-white" />
        <span className="absolute -right-1.5 -bottom-1.5 h-2.5 w-2.5 border border-[#111111] bg-white" />
      </div>
      {/* Coral vertical bar */}
      <div className="absolute right-3 top-6 h-20 w-4 border-2 border-[#111111] bg-[#FF7A5C]" />
      {/* Cyan pill accent */}
      <div className="absolute left-1/3 bottom-1 h-4 w-20 rounded-full border-2 border-[#111111] bg-[#69D2E7]" />
    </div>
  );
}
