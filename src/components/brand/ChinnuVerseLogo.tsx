import React from "react";
import { BRAND } from "@/lib/env.public";
import { cn } from "@/lib/utils";

export interface ChinnuVerseLogoProps {
  variant?: "full" | "navbar" | "mark";
  size?: "sm" | "md" | "lg";
  className?: string;
}

const MARK_SIZE = {
  sm: "h-7 w-7",
  md: "h-9 w-9",
  lg: "h-12 w-12",
} as const;

const WORDMARK_MARK_SIZE = {
  sm: "h-5 min-[360px]:h-6 w-auto",
  md: "h-7 w-auto",
  lg: "h-9 sm:h-11 w-auto",
} as const;

const WORDMARK_TEXT = {
  sm: "text-lg min-[360px]:text-xl",
  md: "text-2xl",
  lg: "text-3xl sm:text-4xl",
} as const;

/**
 * Vector emblem faithful to CHINNUVERSE_BRAND_GUIDELINES.md:
 * Warm White (#F5F0E8) geometric 'C' wrapping Cinema Red (#C91D2E) play triangle,
 * curved perforated filmstrip arc, and 4-point star sparkle.
 */
export function ChinnuVerseMark({
  className,
  showFilmstrip = true,
  tightWordmark = false,
}: {
  className?: string;
  showFilmstrip?: boolean;
  tightWordmark?: boolean;
}) {
  return (
    <svg
      viewBox={
        tightWordmark
          ? showFilmstrip
            ? "11 11 43 48"
            : "11 11 38 43"
          : "0 0 64 64"
      }
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={cn("shrink-0", className)}
    >
      {/* Subtle Cinema Red play glow */}
      <circle cx="33" cy="33" r="16" fill="#C91D2E" fillOpacity="0.16" />
      {/* Geometric C */}
      <path
        d="M46.5 22.8C43.1 17.6 37.3 14.4 30.8 14.4C20.2 14.4 12 22.6 12 33.2C12 43.8 20.2 52 30.8 52C37.5 52 43.5 48.6 46.8 43.1L39.6 38.9C37.6 42.1 34.4 43.9 30.8 43.9C24.8 43.9 20.4 39.4 20.4 33.2C20.4 27 24.8 22.5 30.8 22.5C34.3 22.5 37.4 24.1 39.4 27.1L46.5 22.8Z"
        fill="#F5F0E8"
      />
      {/* Cinema Red play triangle inside the C */}
      <path
        d="M27.6 25.9C27.6 25.1 28.5 24.6 29.2 25L40.8 31.8C41.5 32.2 41.5 33.2 40.8 33.6L29.2 40.4C28.5 40.8 27.6 40.3 27.6 39.5V25.9Z"
        fill="#C91D2E"
      />
      {/* 4-point cinema sparkle */}
      <path
        d={
          tightWordmark
            ? "M44.5 11.5L45.7 14.9L49.1 16.1L45.7 17.3L44.5 20.7L43.3 17.3L39.9 16.1L43.3 14.9L44.5 11.5Z"
            : "M52 10L53.6 14.4L58 16L53.6 17.6L52 22L50.4 17.6L46 16L50.4 14.4L52 10Z"
        }
        fill="#F5F0E8"
      />
      {/* Simplified curved filmstrip accent */}
      {showFilmstrip && (
        <path
          d="M15 49.5C24.5 57.2 41.2 56.8 51.5 46.2"
          stroke="#C91D2E"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeDasharray="3.5 4"
        />
      )}
    </svg>
  );
}

export function ChinnuVerseLogo({
  variant = "navbar",
  size = "md",
  className,
}: ChinnuVerseLogoProps) {
  if (variant === "mark") {
    return (
      <span className={cn("inline-flex items-center select-none", className)}>
        <ChinnuVerseMark className={MARK_SIZE[size]} />
        <span className="sr-only">{BRAND.name}</span>
      </span>
    );
  }

  return (
    <div
      className={cn(
        "inline-flex flex-col items-start select-none",
        className
      )}
    >
      <div className="relative inline-flex items-center gap-0">
        <ChinnuVerseMark
          className={WORDMARK_MARK_SIZE[size]}
          showFilmstrip={variant === "full"}
          tightWordmark
        />
        <span
          className={cn(
            "font-display font-bold tracking-tight text-warm-white leading-none -ml-0.5",
            WORDMARK_TEXT[size]
          )}
        >
          hinnu<span className="text-warm-white">Verse</span>
        </span>
        {/* Sparkle above V/s */}
        <svg
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="h-3.5 w-3.5 -mt-4 -ml-0.5 text-warm-white opacity-90"
        >
          <path
            d="M12 2L14.2 9.8L22 12L14.2 14.2L12 22L9.8 14.2L2 12L9.8 9.8L12 2Z"
            fill="currentColor"
          />
        </svg>
      </div>

      {variant === "full" && (
        <div className="mt-2 flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="h-0.5 w-6 rounded-full bg-gradient-to-r from-transparent to-cinema-red"
          />
          <span className="text-xs sm:text-sm font-medium tracking-wide text-warm-white/85 italic">
            {BRAND.tagline}
          </span>
          <span
            aria-hidden="true"
            className="h-0.5 w-6 rounded-full bg-gradient-to-l from-transparent to-cinema-red"
          />
        </div>
      )}
    </div>
  );
}
