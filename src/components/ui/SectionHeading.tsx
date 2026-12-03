import React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

interface SectionHeadingProps {
  title: string;
  subtitle?: string;
  actionHref?: string;
  actionLabel?: string;
  onActionClick?: () => void;
  rightSlot?: React.ReactNode;
  className?: string;
}

/**
 * Unified ChinnuVerse section header with Cinema Red left vertical bar
 * and optional pill action button matching the visual reference.
 */
export function SectionHeading({
  title,
  subtitle,
  actionHref,
  actionLabel,
  onActionClick,
  rightSlot,
  className,
}: SectionHeadingProps) {
  return (
    <div className={cn("flex items-center justify-between gap-3", className)}>
      <div className="flex min-w-0 items-start gap-2.5 sm:items-center">
        <span
          aria-hidden="true"
          className="mt-1 h-5 w-1 shrink-0 rounded-full bg-cinema-red sm:mt-0 sm:h-6"
        />
        <div className="min-w-0">
          <h2 className="truncate font-display text-lg font-bold tracking-tight text-warm-white sm:text-xl md:text-2xl">
            {title}
          </h2>
          {subtitle && (
            <p className="mt-0.5 line-clamp-1 text-xs text-muted sm:text-sm">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {rightSlot}
        {actionHref && actionLabel ? (
          <Link
            href={actionHref}
            className="inline-flex items-center gap-1 rounded-full border border-border-strong bg-charcoal px-3 py-1.5 text-xs font-medium text-warm-white transition-colors hover:border-cinema-red/70 hover:text-gold whitespace-nowrap"
          >
            <span>{actionLabel}</span>
            <ArrowRight className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
          </Link>
        ) : actionLabel && onActionClick ? (
          <button
            type="button"
            onClick={onActionClick}
            className="inline-flex items-center gap-1 rounded-full border border-border-strong bg-charcoal px-3 py-1.5 text-xs font-medium text-warm-white transition-colors hover:border-cinema-red/70 hover:text-gold whitespace-nowrap cursor-pointer"
          >
            <span>{actionLabel}</span>
            <ArrowRight className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
