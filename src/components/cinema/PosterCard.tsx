"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Bookmark, Film, Star } from "lucide-react";
import { useGuestLibrary } from "@/components/providers/GuestLibraryProvider";
import { cn } from "@/lib/utils";
import type { MovieCard } from "@/types/media";

export interface PosterCardProps {
  item: MovieCard;
  rank?: number;
  progressPercent?: number;
  className?: string;
}

export function getTitleDetailHref(
  item: Pick<MovieCard, "provider" | "subjectId" | "mediaType">
): string {
  const segment = item.mediaType === "series" ? "series" : "movie";
  return `/${segment}/${encodeURIComponent(item.provider)}/${encodeURIComponent(item.subjectId)}`;
}

export function PosterCard({
  item,
  rank,
  progressPercent,
  className,
}: PosterCardProps) {
  const { isSaved, toggleWatchlist } = useGuestLibrary();
  const [imgFailed, setImgFailed] = useState(false);

  const saved = isSaved(item.id);
  const href = getTitleDetailHref(item);
  const showFallback = !item.posterUrl || imgFailed;

  return (
    <article className={cn("group relative flex flex-col", className)}>
      {/* 2:3 Poster Frame */}
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl border border-border bg-charcoal shadow-[var(--cv-shadow-card)] transition-all duration-300 group-hover:-translate-y-1 group-hover:border-cinema-red/50 group-hover:shadow-[0_18px_36px_-14px_rgba(0,0,0,0.9),0_0_20px_-6px_rgba(201,29,46,0.3)]">
        <Link
          href={href}
          aria-label={`View ${item.title}`}
          className="block h-full w-full"
        >
          {showFallback ? (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-b from-charcoal-elevated to-midnight p-4 text-center">
              <Film className="h-8 w-8 text-cinema-red/80" />
              <span className="line-clamp-2 text-xs font-medium text-muted">
                {item.title}
              </span>
            </div>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={item.posterUrl}
              alt={`${item.title} poster`}
              loading="lazy"
              decoding="async"
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            />
          )}

          {/* Subtle bottom gradient for clean progress / bookmark contrast */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-midnight/85 via-midnight/25 to-transparent"
          />
        </Link>

        {/* Top-left Rank, Year, or Language/Media Chip */}
        {typeof rank === "number" ? (
          <span className="pointer-events-none absolute left-2 top-2 inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-warm-white/15 bg-midnight/85 px-1.5 font-display text-[11px] font-bold text-gold backdrop-blur-sm">
            #{rank}
          </span>
        ) : item.year ? (
          <span className="pointer-events-none absolute left-2 top-2 rounded-md border border-warm-white/10 bg-midnight/80 px-2 py-0.5 text-[11px] font-semibold text-warm-white/95 tabular-nums backdrop-blur-sm">
            {item.year}
          </span>
        ) : (
          <span className="pointer-events-none absolute left-2 top-2 rounded-md border border-warm-white/10 bg-midnight/80 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-warm-white/90 backdrop-blur-sm">
            {item.languageLabel
              ? item.languageLabel
              : item.mediaType === "series"
                ? "Series"
                : "Movie"}
          </span>
        )}

        {/* Top-right Gold Rating Badge when real rating exists */}
        {typeof item.rating === "number" && item.rating > 0 && (
          <span className="pointer-events-none absolute right-2 top-2 inline-flex items-center gap-1 rounded-md border border-gold/25 bg-midnight/85 px-1.5 py-0.5 text-[11px] font-bold text-gold tabular-nums backdrop-blur-sm">
            <Star className="h-3 w-3 fill-gold text-gold" aria-hidden="true" />
            {item.rating.toFixed(1)}
          </span>
        )}

        {/* Bottom-right Watchlist Bookmark (keeps top-right clear for rating badge) */}
        <button
          type="button"
          aria-label={
            saved
              ? `Remove ${item.title} from watchlist`
              : `Add ${item.title} to watchlist`
          }
          aria-pressed={saved}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleWatchlist(item);
          }}
          className={cn(
            "absolute bottom-2.5 right-2 z-10 inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full border transition-all duration-200 cursor-pointer",
            saved
              ? "border-cinema-red bg-cinema-red text-warm-white opacity-100 shadow-[var(--cv-shadow-red-glow)]"
              : "border-warm-white/20 bg-midnight/85 text-warm-white opacity-100 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 hover:border-cinema-red hover:bg-charcoal"
          )}
        >
          <Bookmark className={cn("h-3.5 w-3.5 sm:h-4 sm:w-4", saved && "fill-current")} />
        </button>

        {/* Optional Resume Progress Bar */}
        {typeof progressPercent === "number" && progressPercent > 0 && (
          <div
            aria-label={`${Math.round(progressPercent)}% watched`}
            className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-warm-white/20"
          >
            <div
              className="h-full bg-cinema-red"
              style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
            />
          </div>
        )}
      </div>

      {/* Title & Compact Metadata */}
      <Link href={href} className="mt-2 block space-y-0.5 focus:outline-none">
        <h3 className="truncate text-sm font-medium text-warm-white transition-colors group-hover:text-gold md:text-[15px]">
          {item.title}
        </h3>
        <div className="flex items-center gap-1.5 text-[11px] text-muted tabular-nums">
          <span className="capitalize">
            {item.mediaType === "series" ? "Series" : "Movie"}
          </span>
          {item.languageLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span className="truncate">{item.languageLabel}</span>
            </>
          )}
          {typeof item.year === "number" && typeof rank === "number" && (
            <>
              <span aria-hidden="true">·</span>
              <span>{item.year}</span>
            </>
          )}
        </div>
      </Link>
    </article>
  );
}
