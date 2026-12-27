"use client";

import * as React from "react";
import { NyxeMiniBadge } from "@/components/ui/neo-artwork";
import { cn } from "@/lib/utils";

export { NyxeMiniBadge };

export function HandDrawnCircleLoop({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 260 96"
      fill="none"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute -inset-x-2 -inset-y-1 h-[calc(100%+8px)] w-[calc(100%+16px)] select-none",
        className
      )}
    >
      <path
        d="M22 44 C20 16, 95 7, 168 12 C230 16, 250 38, 240 60 C228 84, 152 90, 80 84 C20 79, 8 56, 30 33 C52 12, 138 10, 224 22"
        stroke="#FF7A5C"
        strokeWidth="4.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12 60 C34 86, 128 88, 206 78 C242 73, 252 46, 232 28"
        stroke="#F4D738"
        strokeWidth="3.2"
        strokeLinecap="round"
        opacity="0.9"
      />
    </svg>
  );
}

export function BrushWordLife({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 184 72"
      width="184"
      height="72"
      fill="none"
      aria-hidden="true"
      style={{
        width: "clamp(174px, min(52vw, 43.4vh), 430px)",
        height: "clamp(68px, min(20.3vw, 17vh), 168px)",
      }}
      className={cn("block -rotate-1 select-none shrink-0", className)}
    >
      <g
        stroke="#FF7A5C"
        strokeWidth="9.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {/* L */}
        <path d="M16 14 L12 56 L42 54" />
        {/* I */}
        <path d="M60 16 L58 55" />
        {/* F */}
        <path d="M82 55 L84 15 L112 14 M83 34 L104 33" />
        {/* E */}
        <path d="M126 55 L128 15 L156 14 M127 34 L148 33 M126 55 L155 54" />
        {/* Comma */}
        <path d="M170 49 Q173 59 165 65" strokeWidth="8.5" />
      </g>
    </svg>
  );
}

export function BrushWordDailyHabits({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 384 72"
      width="384"
      height="72"
      fill="none"
      aria-hidden="true"
      style={{
        width: "clamp(266px, min(80vw, 66.6vh), 682px)",
        height: "clamp(50px, min(15vw, 12.5vh), 128px)",
      }}
      className={cn("block select-none shrink-0", className)}
    >
      <g
        stroke="#111111"
        strokeWidth="7.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {/* D */}
        <path d="M12 14 L12 56 M12 15 C34 14 36 55 12 55" />
        {/* A */}
        <path d="M44 56 L56 14 L68 56 M48 41 L64 41" />
        {/* I */}
        <path d="M82 15 L82 56" />
        {/* L */}
        <path d="M98 14 L98 56 L120 55" />
        {/* Y */}
        <path d="M128 15 L140 36 L152 15 M140 36 L139 56" />

        {/* H */}
        <path d="M176 14 L176 56 M200 14 L200 56 M176 35 L200 35" />
        {/* A */}
        <path d="M214 56 L226 14 L238 56 M218 41 L234 41" />
        {/* B */}
        <path d="M252 14 L252 56 M252 15 C274 14 274 34 252 34 M252 34 C278 34 278 56 252 56" />
        {/* I */}
        <path d="M292 15 L292 56" />
        {/* T */}
        <path d="M306 15 L334 15 M320 15 L320 56" />
        {/* S */}
        <path d="M368 18 C355 10 343 22 355 32 C368 41 369 55 349 56 C344 56 341 54 339 51" />
      </g>
    </svg>
  );
}

export function HandDrawnMultiUnderline({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 420 26"
      fill="none"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={cn(
        "pointer-events-none block h-4 sm:h-5 w-[clamp(240px,56vw,640px)] select-none",
        className
      )}
    >
      <path
        d="M8 10 C110 6, 300 5, 412 9 C325 14, 140 16, 28 16 C120 19, 285 20, 398 18"
        stroke="#FF7A5C"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M44 21 C150 22, 275 21, 368 14"
        stroke="#F4D738"
        strokeWidth="2.5"
        strokeLinecap="round"
        opacity="0.9"
      />
    </svg>
  );
}

export function NyxePortalMascot({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "relative mx-auto flex w-[clamp(170px,min(48vw,27vh),285px)] flex-col items-center select-none shrink-0",
        className
      )}
    >
      <svg
        viewBox="0 0 280 205"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="NYXIE mascot waving from portal"
        className="w-full h-auto overflow-visible"
      >
        {/* Solid Black Oval Ground Portal */}
        <ellipse cx="140" cy="182" rx="116" ry="18" fill="#111111" />
        <ellipse
          cx="140"
          cy="182"
          rx="104"
          ry="13"
          stroke="#F4D738"
          strokeWidth="1.5"
          strokeDasharray="6 8"
          opacity="0.65"
        />

        {/* Left Arm & White Gloved Hand */}
        <path
          d="M90 128 Q62 146 66 164"
          stroke="#111111"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <g stroke="#111111" strokeWidth="2.4" strokeLinejoin="round">
          <path
            d="M57 162 C55 157, 63 155, 67 159 L74 164 C77 168, 72 176, 65 175 L57 172 C53 170, 54 165, 57 162 Z"
            fill="#FFFDF7"
          />
          <path
            d="M61 167 L64 171 M65 166 L68 170"
            strokeLinecap="round"
            strokeWidth="1.8"
          />
        </g>

        {/* Coral Gumdrop Mascot Body with Neo-Brutalist Outline */}
        <path
          d="M84 180 C88 106, 105 26, 140 26 C175 26, 192 106, 196 180 Z"
          fill="#FF7A5C"
          stroke="#111111"
          strokeWidth="3.2"
          strokeLinejoin="round"
        />

        {/* Subtle Vertical Texture Accents */}
        <path
          d="M114 58 C110 105, 108 145, 108 174 M140 44 V175 M166 58 C170 105, 172 145, 172 174"
          stroke="#FFA07A"
          strokeWidth="2"
          strokeLinecap="round"
          opacity="0.55"
        />

        {/* Cute Yellow NX Lapel Pin */}
        <circle
          cx="162"
          cy="132"
          r="9"
          fill="#F4D738"
          stroke="#111111"
          strokeWidth="2"
        />
        <text
          x="162"
          y="135"
          textAnchor="middle"
          fontSize="7.5"
          fontWeight="900"
          fill="#111111"
        >
          NX
        </text>

        {/* Expressive Half-Lidded Eyes */}
        <g>
          <ellipse
            cx="131"
            cy="72"
            rx="7"
            ry="9.5"
            fill="#FFFDF7"
            stroke="#111111"
            strokeWidth="2.4"
          />
          <ellipse
            cx="148"
            cy="72"
            rx="7"
            ry="9.5"
            fill="#FFFDF7"
            stroke="#111111"
            strokeWidth="2.4"
          />
          {/* Calm Half-Lids */}
          <path
            d="M124 70 H138 C137 64, 125 64, 124 70 Z"
            fill="#FF7A5C"
            stroke="#111111"
            strokeWidth="2"
          />
          <path
            d="M141 70 H155 C154 64, 142 64, 141 70 Z"
            fill="#FF7A5C"
            stroke="#111111"
            strokeWidth="2"
          />
          {/* Pupils */}
          <circle cx="131" cy="74" r="2.2" fill="#111111" />
          <circle cx="148" cy="74" r="2.2" fill="#111111" />
          {/* Tiny Calm Smile */}
          <path
            d="M135 94 Q140 97 145 94"
            stroke="#111111"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </g>

        {/* Right Arm Raised + Peace Sign Gloved Hand */}
        <path
          d="M190 124 Q220 126 226 98"
          stroke="#111111"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <g
          stroke="#111111"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path
            d="M222 84 L217 70 C216 67, 221 66, 222 69 L226 81"
            fill="#FFFDF7"
          />
          <path
            d="M228 83 L233 69 C234 66, 239 67, 238 70 L233 85"
            fill="#FFFDF7"
          />
          <path
            d="M218 86 C216 82, 236 81, 236 89 L234 99 C233 103, 220 103, 219 98 Z"
            fill="#FFFDF7"
          />
        </g>
      </svg>
    </div>
  );
}
