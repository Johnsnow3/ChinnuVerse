"use client";

import React from "react";
import { cn } from "@/lib/utils";

export interface GenreChipProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  label: string;
}

export function GenreChip({
  active = false,
  label,
  className,
  ...props
}: GenreChipProps) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn(
        "inline-flex min-h-9 items-center rounded-full border px-4 py-1.5 text-xs font-medium transition-all duration-150 cursor-pointer select-none",
        active
          ? "border-cinema-red bg-cinema-red text-warm-white shadow-[var(--cv-shadow-red-glow)]"
          : "border-border bg-charcoal text-muted hover:border-border-strong hover:bg-charcoal-elevated hover:text-warm-white",
        className
      )}
      {...props}
    >
      {label}
    </button>
  );
}
