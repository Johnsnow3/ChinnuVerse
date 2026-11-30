"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";

export interface BackButtonProps {
  fallbackHref?: string;
  label?: string;
  ariaLabel?: string;
  className?: string;
}

export function hasSameOriginHistory(): boolean {
  if (typeof window === "undefined") return false;
  if (window.history.length <= 1) return false;
  if (!document.referrer) return false;
  try {
    const refUrl = new URL(document.referrer);
    return (
      refUrl.origin === window.location.origin &&
      refUrl.href !== window.location.href
    );
  } catch {
    return false;
  }
}

export function BackButton({
  fallbackHref = "/",
  label = "Back",
  ariaLabel,
  className,
}: BackButtonProps) {
  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (hasSameOriginHistory()) {
      e.preventDefault();
      window.history.back();
    }
  };

  return (
    <Link
      href={fallbackHref}
      onClick={handleClick}
      aria-label={ariaLabel || label}
      className={cn(
        "inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border-strong bg-charcoal/90 px-3 py-1.5 text-xs font-medium text-warm-white transition-colors hover:border-cinema-red/60 hover:bg-charcoal-elevated cursor-pointer",
        className
      )}
    >
      <ArrowLeft className="h-4 w-4 shrink-0" />
      <span>{label}</span>
    </Link>
  );
}
