"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Clapperboard,
  Film,
  Loader2,
  RefreshCw,
  Search,
  Tv,
} from "lucide-react";
import { getTitleDetailHref } from "@/components/cinema/PosterCard";
import { cn } from "@/lib/utils";
import type { SearchSuggestionItem } from "@/types/provider";

export interface GlobalSearchDropdownProps {
  id: string;
  query: string;
  open: boolean;
  loading: boolean;
  error: string | null;
  items: SearchSuggestionItem[];
  activeIndex: number;
  onActiveIndexChange: (idx: number) => void;
  onSelectHref: (href: string) => void;
  onRetry: () => void;
  onSeeAll: () => void;
}

function SuggestionRowThumbnail({
  title,
  posterUrl,
  isSeries,
}: {
  title: string;
  posterUrl?: string;
  isSeries: boolean;
}) {
  const [imgErr, setImgErr] = useState(false);

  if (!posterUrl || imgErr) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-gradient-to-b from-charcoal-elevated to-midnight text-muted">
        {isSeries ? (
          <Tv className="h-4 w-4 text-cinema-red/80" />
        ) : (
          <Film className="h-4 w-4 text-cinema-red/80" />
        )}
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={posterUrl}
      alt={title}
      loading="lazy"
      decoding="async"
      onError={() => setImgErr(true)}
      className="h-full w-full object-cover"
    />
  );
}

/**
 * Anchored live search suggestion dropdown matching Reference Image 2.
 * Fits mobile viewports inside a bounded internal-scroll container above page content.
 */
export function GlobalSearchDropdown({
  id,
  query,
  open,
  loading,
  error,
  items,
  activeIndex,
  onActiveIndexChange,
  onSelectHref,
  onRetry,
  onSeeAll,
}: GlobalSearchDropdownProps) {
  const trimmed = query.trim();
  if (!open || trimmed.length < 2) return null;

  return (
    <div
      id={id}
      role="listbox"
      aria-label="Live search suggestions"
      className={cn(
        "z-[65] overflow-hidden rounded-2xl border border-white/15 bg-[#121216]/98 backdrop-blur-xl",
        "shadow-[0_24px_48px_rgba(0,0,0,0.9),0_8px_28px_-10px_rgba(201,29,46,0.35)]",
        "fixed inset-x-3 top-[3.75rem] max-h-[min(64dvh,430px)]",
        "sm:absolute sm:inset-x-auto sm:right-0 sm:top-[calc(100%+0.5rem)] sm:w-[400px] md:w-[440px]"
      )}
    >
      <div className="max-h-[min(52dvh,356px)] overflow-y-auto divide-y divide-white/[0.07]">
        {loading && items.length === 0 ? (
          <div className="flex items-center justify-center gap-2.5 px-4 py-6 text-xs sm:text-sm text-muted">
            <Loader2 className="h-4 w-4 animate-spin text-cinema-red" />
            <span>Searching catalog for “{trimmed}”...</span>
          </div>
        ) : error ? (
          <div className="flex items-center justify-between gap-3 px-4 py-4 text-xs sm:text-sm">
            <span className="flex items-center gap-2 text-muted">
              <AlertCircle className="h-4 w-4 shrink-0 text-gold" />
              <span>{error}</span>
            </span>
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border-strong bg-charcoal px-3 py-1 text-xs font-medium text-warm-white hover:border-cinema-red cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" />
              Retry
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="px-4 py-5 text-center text-xs sm:text-sm text-muted">
            No matching titles found for “{trimmed}”.
          </div>
        ) : (
          items.map((item, idx) => {
            const sub = item.subject;
            const href = sub
              ? getTitleDetailHref(sub)
              : `/search?q=${encodeURIComponent(item.word)}`;
            const isSeries = sub?.mediaType === "series";
            const typeText = isSeries ? "TV Series" : sub ? "Movie" : "Search term";
            const yearText = sub?.year ? String(sub.year) : null;
            const ratingBadge =
              sub && typeof sub.rating === "number" && sub.rating > 0
                ? sub.rating.toFixed(1)
                : null;
            const active = activeIndex === idx;

            return (
              <Link
                key={`${sub?.id || item.word}-${idx}`}
                id={`${id}-opt-${idx}`}
                role="option"
                aria-selected={active}
                href={href}
                onMouseEnter={() => onActiveIndexChange(idx)}
                onClick={(e) => {
                  e.preventDefault();
                  onSelectHref(href);
                }}
                className={cn(
                  "flex items-center gap-3 px-3.5 py-2.5 transition-colors",
                  active
                    ? "bg-cinema-red/18 text-white"
                    : "text-warm-white hover:bg-white/[0.06]"
                )}
              >
                <div className="h-14 w-10 sm:h-16 sm:w-11 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-midnight">
                  <SuggestionRowThumbnail
                    title={sub?.title || item.word}
                    posterUrl={sub?.posterUrl}
                    isSeries={isSeries}
                  />
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <p className="line-clamp-2 text-xs sm:text-sm font-semibold leading-snug text-warm-white">
                    {sub?.title || item.word}
                  </p>
                  <p className="flex items-center gap-1.5 text-[11px] sm:text-xs text-muted">
                    {isSeries ? (
                      <Tv className="h-3.5 w-3.5 shrink-0 text-muted-2" aria-hidden="true" />
                    ) : (
                      <Clapperboard className="h-3.5 w-3.5 shrink-0 text-muted-2" aria-hidden="true" />
                    )}
                    <span>{typeText}</span>
                    {yearText && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{yearText}</span>
                      </>
                    )}
                  </p>
                </div>

                {ratingBadge && (
                  <span className="shrink-0 rounded-md border border-gold/40 bg-gold/10 px-2 py-0.5 text-[10px] font-bold text-gold tabular-nums">
                    ★ {ratingBadge}
                  </span>
                )}
              </Link>
            );
          })
        )}
      </div>

      {/* Footer action bar */}
      <button
        type="button"
        id={`${id}-see-all`}
        onClick={onSeeAll}
        className={cn(
          "flex w-full items-center justify-between gap-2 border-t border-white/10 bg-[#1B1215]/95 px-4 py-3 text-left text-xs sm:text-sm font-medium transition-colors hover:bg-cinema-red/20 cursor-pointer",
          activeIndex === items.length && items.length > 0 && "bg-cinema-red/20"
        )}
      >
        <span className="flex min-w-0 items-center gap-2 text-[#F38C96]">
          <Search className="h-4 w-4 shrink-0 text-cinema-red" aria-hidden="true" />
          <span className="truncate">See all results for “{trimmed}”</span>
        </span>
        <ArrowRight className="h-4 w-4 shrink-0 text-cinema-red" aria-hidden="true" />
      </button>
    </div>
  );
}
