"use client";

import React, { useRef } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, ArrowRight } from "lucide-react";
import { PosterCard } from "@/components/cinema/PosterCard";
import { MovieRailSkeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/utils";
import type { MovieCard } from "@/types/media";

export interface MovieRailProps {
  title: string;
  subtitle?: string;
  items: MovieCard[];
  seeAllHref?: string;
  seeAllLabel?: string;
  ranked?: boolean;
  layout?: "rail" | "grid";
  loading?: boolean;
  className?: string;
}

export function MovieRail({
  title,
  subtitle,
  items,
  seeAllHref,
  seeAllLabel = "More",
  ranked = false,
  layout = "rail",
  loading = false,
  className,
}: MovieRailProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);

  if (loading) {
    return (
      <section className={cn("space-y-4", className)}>
        <MovieRailSkeleton />
      </section>
    );
  }

  if (items.length === 0) return null;

  const scrollByDirection = (dir: "left" | "right") => {
    const el = scrollerRef.current;
    if (!el) return;
    const delta = Math.max(260, Math.round(el.clientWidth * 0.78));
    el.scrollBy({
      left: dir === "left" ? -delta : delta,
      behavior: "smooth",
    });
  };

  return (
    <section
      aria-label={title}
      className={cn("cv-rail-contain space-y-4", className)}
    >
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-start gap-2.5 sm:items-center">
          <span
            aria-hidden="true"
            className="mt-1 h-5 w-1 shrink-0 rounded-full bg-cinema-red sm:mt-0 sm:h-6"
          />
          <div>
            <h2 className="font-display text-lg font-bold tracking-tight text-warm-white sm:text-xl md:text-2xl">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-xs sm:text-sm text-muted line-clamp-1">{subtitle}</p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {layout === "rail" && (
            <div className="hidden md:flex items-center gap-1.5">
              <button
                type="button"
                aria-label={`Scroll ${title} left`}
                onClick={() => scrollByDirection("left")}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-charcoal text-muted transition-colors hover:border-border-strong hover:text-warm-white cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label={`Scroll ${title} right`}
                onClick={() => scrollByDirection("right")}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-charcoal text-muted transition-colors hover:border-border-strong hover:text-warm-white cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}

          {seeAllHref && (
            <Link
              href={seeAllHref}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border-strong bg-charcoal px-3.5 py-1.5 text-xs font-medium text-warm-white transition-colors hover:border-cinema-red/70 hover:text-gold"
            >
              {seeAllLabel}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>
      </div>

      {layout === "grid" ? (
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {items.map((item, idx) => (
            <PosterCard
              key={item.id}
              item={item}
              rank={ranked ? idx + 1 : undefined}
            />
          ))}
        </div>
      ) : (
        <div
          ref={scrollerRef}
          tabIndex={0}
          aria-label={`${title} carousel`}
          className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3.5 overflow-x-auto px-4 pb-2 md:mx-0 md:gap-4 md:px-0"
        >
          {items.map((item, idx) => (
            <div
              key={item.id}
              className="w-[45%] shrink-0 snap-start sm:w-[30%] md:w-[22.5%] lg:w-[17.5%] xl:w-[15.2%]"
            >
              <PosterCard item={item} rank={ranked ? idx + 1 : undefined} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
