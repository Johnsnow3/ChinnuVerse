"use client";

import React from "react";
import { cn } from "@/lib/utils";
import type { StreamingProviderId } from "../types";

interface OttBrandLogoProps {
  providerId: StreamingProviderId;
  variant?: "emblem" | "badge" | "wordmark";
  className?: string;
}

/**
 * Clean vector provider marks rendered directly in UI so platform branding stays
 * razor-sharp across dark cards, hero panels, filter chips, and poster badges.
 */
export function OttBrandLogo({
  providerId,
  variant = "wordmark",
  className,
}: OttBrandLogoProps) {
  if (providerId === "NetflixMirror") {
    if (variant === "badge" || variant === "emblem") {
      return (
        <span
          aria-label="Netflix"
          className={cn("inline-flex items-center justify-center", className)}
        >
          <svg
            viewBox="0 0 24 24"
            className="h-full w-full"
            aria-hidden="true"
          >
            <path d="M5 2h3.8l6.4 13.6V2H19v20h-3.6L8.8 8.2V22H5V2Z" fill="#E50914" />
          </svg>
        </span>
      );
    }

    return (
      <span
        aria-label="Netflix"
        className={cn("inline-flex items-center gap-1.5", className)}
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden="true">
          <path d="M5 2h3.8l6.4 13.6V2H19v20h-3.6L8.8 8.2V22H5V2Z" fill="#E50914" />
        </svg>
        <span className="font-display text-sm font-bold tracking-tight text-white">
          Netflix
        </span>
      </span>
    );
  }

  if (providerId === "DisneyMirror") {
    return (
      <span
        aria-label="Disney+"
        className={cn("inline-flex items-center gap-1", className)}
      >
        <svg
          viewBox="0 0 92 34"
          className={cn(
            variant === "badge" ? "h-4 w-auto" : "h-6 w-auto"
          )}
          aria-hidden="true"
        >
          <path
            d="M12 15C24 4 56 3 72 15"
            fill="none"
            stroke="#38BDF8"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <text
            x="4"
            y="27"
            fill="#FFFFFF"
            fontFamily="system-ui, -apple-system, sans-serif"
            fontSize="16"
            fontWeight="700"
            letterSpacing="-0.3"
          >
            Disney
          </text>
          <path
            d="M72 17v9M67.5 21.5h9"
            stroke="#60A5FA"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      </span>
    );
  }

  return (
    <span
      aria-label="Prime Video"
      className={cn("inline-flex items-center", className)}
    >
      <svg
        viewBox="0 0 96 34"
        className={cn(variant === "badge" ? "h-4 w-auto" : "h-6 w-auto")}
        aria-hidden="true"
      >
        <text
          x="2"
          y="16"
          fill="#FFFFFF"
          fontFamily="system-ui, -apple-system, sans-serif"
          fontSize="13.5"
          fontWeight="700"
        >
          prime video
        </text>
        <path
          d="M14 23c15 8 34 8 51-1"
          fill="none"
          stroke="#00A8E1"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M61 19l5 3-3 5"
          fill="none"
          stroke="#00A8E1"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
