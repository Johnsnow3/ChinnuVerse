"use client";

import React from "react";
import { cn } from "@/lib/utils";

export interface ChinnuVerseLoaderProps {
  label?: string;
  compact?: boolean;
  className?: string;
}

/**
 * Lightweight CSS/SVG loader inspired by Loading_Animation_Storyboard.png
 * and CHINNUVERSE_BRAND_GUIDELINES.md Section 8.
 */
export function ChinnuVerseLoader({
  label = "LOADING CHINNUVERSE...",
  compact = false,
  className,
}: ChinnuVerseLoaderProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex flex-col items-center justify-center text-center select-none",
        compact ? "gap-3 py-6" : "gap-5 py-12",
        className
      )}
    >
      <div
        className={cn(
          "relative flex items-center justify-center",
          compact ? "h-12 w-12" : "h-20 w-20"
        )}
      >
        {/* Outer rotating perforated filmstrip ring */}
        <svg
          viewBox="0 0 80 80"
          fill="none"
          aria-hidden="true"
          className="h-full w-full animate-spin"
          style={{ animationDuration: "2.4s" }}
        >
          <circle
            cx="40"
            cy="40"
            r="34"
            stroke="#C91D2E"
            strokeOpacity="0.25"
            strokeWidth="5"
          />
          <path
            d="M64 16A34 34 0 1 0 64 64"
            stroke="#F5F0E8"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray="6 6"
          />
          <path
            d="M40 6A34 34 0 0 1 70 24"
            stroke="#C91D2E"
            strokeWidth="5"
            strokeLinecap="round"
          />
        </svg>

        {/* Center Cinema Red play icon */}
        <svg
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={cn(
            "absolute text-cinema-red drop-shadow-[0_0_12px_rgba(201,29,46,0.7)]",
            compact ? "h-4 w-4 ml-0.5" : "h-7 w-7 ml-1"
          )}
        >
          <path
            d="M6 4.75C6 4.05 6.78 3.63 7.36 4.02L19.1 11.27C19.65 11.61 19.65 12.39 19.1 12.73L7.36 19.98C6.78 20.37 6 19.95 6 19.25V4.75Z"
            fill="currentColor"
          />
        </svg>
      </div>

      <p className="font-display text-xs sm:text-sm tracking-[0.26em] text-warm-white/80 uppercase">
        {label}
      </p>
    </div>
  );
}
