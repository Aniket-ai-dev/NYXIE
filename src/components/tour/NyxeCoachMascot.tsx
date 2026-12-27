"use client";

import { motion } from "motion/react";
import { cn } from "@/lib/utils";

export type MascotPose = "wave" | "calm" | "point" | "celebrate";

export function NyxeCoachMascot({
  pose = "wave",
  size = "lg",
  className,
}: {
  pose?: MascotPose;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const dimClass =
    size === "sm"
      ? "h-16 w-16"
      : size === "md"
        ? "h-24 w-24"
        : "h-36 w-40 sm:h-40 sm:w-44";

  return (
    <motion.div
      initial={{ scale: 0.9, y: 6 }}
      animate={{ scale: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 260, damping: 20 }}
      className={cn("relative inline-flex shrink-0 items-center justify-center", dimClass, className)}
    >
      <motion.svg
        viewBox="0 0 280 215"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label={`NYXIE mascot (${pose})`}
        className="h-full w-full overflow-visible select-none"
        animate={
          pose === "calm"
            ? { y: [0, -4, 0] }
            : pose === "celebrate"
              ? { y: [0, -6, 0] }
              : { y: [0, -2, 0] }
        }
        transition={{
          duration: pose === "celebrate" ? 1.6 : 2.8,
          repeat: Infinity,
          ease: "easeInOut",
        }}
      >
        {/* Portal Shadow */}
        <ellipse cx="140" cy="186" rx="100" ry="18" fill="#111111" />
        <ellipse
          cx="140"
          cy="186"
          rx="90"
          ry="13"
          fill="none"
          stroke="#FAF6EE"
          strokeWidth="1.8"
          strokeDasharray="6 6"
          opacity="0.7"
        />

        {/* Expressive Pose Sparkles */}
        {pose === "calm" || pose === "celebrate" ? (
          <g>
            <path
              d="M52 54 L55 62 L63 65 L55 68 L52 76 L49 68 L41 65 L49 62 Z"
              fill="#F4D738"
              stroke="#111111"
              strokeWidth="1.8"
            />
            <circle
              cx="228"
              cy="48"
              r="7"
              fill={pose === "celebrate" ? "#BAFCA2" : "#87CEEB"}
              stroke="#111111"
              strokeWidth="2"
            />
          </g>
        ) : null}

        {pose === "celebrate" ? (
          <g>
            <path
              d="M234 86 L237 93 L244 96 L237 99 L234 106 L231 99 L224 96 L231 93 Z"
              fill="#FFB2EF"
              stroke="#111111"
              strokeWidth="1.8"
            />
            <circle
              cx="46"
              cy="108"
              r="5.5"
              fill="#87CEEB"
              stroke="#111111"
              strokeWidth="2"
            />
          </g>
        ) : null}

        {/* Left Arm */}
        {pose === "celebrate" ? (
          <g>
            <path
              d="M92 126 Q62 114 54 84"
              stroke="#111111"
              strokeWidth="5"
              strokeLinecap="round"
            />
            <circle
              cx="53"
              cy="79"
              r="9"
              fill="#FFFDF7"
              stroke="#111111"
              strokeWidth="2.4"
            />
          </g>
        ) : (
          <g>
            <path
              d="M90 128 Q58 142 62 162"
              stroke="#111111"
              strokeWidth="5"
              strokeLinecap="round"
            />
            <g transform="translate(52 153)">
              <path
                d="M4 12 C2 6, 9 2, 14 5 L20 11 C22 15, 19 21, 13 21 L7 20 C3 19, 3 15, 4 12 Z"
                fill="#FFFDF7"
                stroke="#111111"
                strokeWidth="2.4"
                strokeLinejoin="round"
              />
            </g>
          </g>
        )}

        {/* Coral Mascot Body */}
        <path
          d="M90 183 L95 110 C100 50, 114 26, 140 26 C166 26, 180 50, 185 110 L190 183 Z"
          fill="#FF7A5C"
          stroke="#111111"
          strokeWidth="3.2"
          strokeLinejoin="round"
        />
        <path
          d="M114 179 C117 118, 121 66, 131 37"
          stroke="#FFA07A"
          strokeWidth="4"
          strokeLinecap="round"
          opacity="0.6"
        />

        {/* Yellow NX Lapel Pin */}
        <circle
          cx="162"
          cy="134"
          r="10"
          fill="#F4D738"
          stroke="#111111"
          strokeWidth="2"
        />
        <text
          x="162"
          y="137.5"
          textAnchor="middle"
          fontSize="8"
          fontWeight="900"
          fill="#111111"
        >
          NX
        </text>

        {/* Eyes + Facial Expression */}
        <g>
          <ellipse
            cx="131"
            cy="72"
            rx="7"
            ry={pose === "calm" ? 8.5 : 9.5}
            fill="#FFFDF7"
            stroke="#111111"
            strokeWidth="2.4"
          />
          <ellipse
            cx="148"
            cy="72"
            rx="7"
            ry={pose === "calm" ? 8.5 : 9.5}
            fill="#FFFDF7"
            stroke="#111111"
            strokeWidth="2.4"
          />

          {pose === "calm" ? (
            <>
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
            </>
          ) : null}

          <circle cx={pose === "point" ? 133 : 131} cy="73" r="2.3" fill="#111111" />
          <circle cx={pose === "point" ? 150 : 148} cy="73" r="2.3" fill="#111111" />

          {/* Smile */}
          {pose === "wave" || pose === "celebrate" ? (
            <path
              d="M132 92 Q140 100 148 92"
              stroke="#111111"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
          ) : (
            <path
              d="M134 94 Q140 98 146 94"
              stroke="#111111"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          )}
        </g>

        {/* Right Arm Pose */}
        {pose === "point" ? (
          <g>
            <path
              d="M190 128 Q216 118 232 108"
              stroke="#111111"
              strokeWidth="5"
              strokeLinecap="round"
            />
            {/* Pointing finger glove */}
            <path
              d="M228 106 L248 96 C251 95, 253 99, 250 101 L234 111 Z"
              fill="#FFFDF7"
              stroke="#111111"
              strokeWidth="2.3"
              strokeLinejoin="round"
            />
            <circle
              cx="230"
              cy="109"
              r="7.5"
              fill="#FFFDF7"
              stroke="#111111"
              strokeWidth="2.3"
            />
          </g>
        ) : (
          <motion.g
            animate={
              pose === "wave" ? { rotate: [0, -8, 8, 0] } : { rotate: 0 }
            }
            transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
            style={{ originX: "190px", originY: "124px" }}
          >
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
          </motion.g>
        )}
      </motion.svg>
    </motion.div>
  );
}
