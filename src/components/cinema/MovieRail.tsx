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
  seeAllLabel = "See all",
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
      className={cn("space-y-4", className)}
    >
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-warm-white md:text-2xl">
            {title}
          </h2>
          {subtitle && (
            <p className="mt-0.5 text-sm text-muted">{subtitle}</p>
          )}
        </div>

        <div className="flex items-center gap-2">
          {layout === "rail" && (
            <div className="hidden sm:flex items-center gap-1.5">
              <button
                type="button"
                aria-label={`Scroll ${title} left`}
                onClick={() => scrollByDirection("left")}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-charcoal text-muted transition-colors hover:border-border-strong hover:text-warm-white cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label={`Scroll ${title} right`}
                onClick={() => scrollByDirection("right")}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-charcoal text-muted transition-colors hover:border-border-strong hover:text-warm-white cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}

          {seeAllHref && (
            <Link
              href={seeAllHref}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-charcoal px-3.5 py-1.5 text-xs font-medium text-warm-white transition-colors hover:border-cinema-red/60 hover:text-gold"
            >
              {seeAllLabel}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>
      </div>

      {layout === "grid" ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:gap-5 lg:grid-cols-5">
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
          className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 md:mx-0 md:px-0"
        >
          {items.map((item, idx) => (
            <div
              key={item.id}
              className="w-[44%] shrink-0 snap-start sm:w-[30%] md:w-[23%] lg:w-[18.8%]"
            >
              <PosterCard item={item} rank={ranked ? idx + 1 : undefined} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
