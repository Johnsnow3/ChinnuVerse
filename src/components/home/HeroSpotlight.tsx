"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Bookmark, ChevronLeft, ChevronRight, Info, Play, Star } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonVariants } from "@/components/ui/Button";
import { getTitleDetailHref } from "@/components/cinema/PosterCard";
import { useGuestLibrary } from "@/components/providers/GuestLibraryProvider";
import { formatRuntimeFromSeconds } from "@/lib/utils";
import type { MovieCard } from "@/types/media";

export function HeroSpotlight({ items }: { items: MovieCard[] }) {
  const { isSaved, toggleWatchlist } = useGuestLibrary();
  const [index, setIndex] = useState(0);

  if (items.length === 0) return null;

  const active = items[index % items.length]!;
  const detailHref = getTitleDetailHref(active);
  const watchHref = `/watch/${encodeURIComponent(active.provider)}/${encodeURIComponent(active.subjectId)}${
    active.detailPath ? `?detailPath=${encodeURIComponent(active.detailPath)}` : ""
  }`;
  const saved = isSaved(active.id);
  const runtime = formatRuntimeFromSeconds(active.durationSeconds);
  const heroImg = active.backdropUrl || active.posterUrl;

  return (
    <section
      aria-label="Featured spotlight"
      className="relative overflow-hidden rounded-2xl border border-border bg-charcoal"
    >
      {/* Background Backdrop Image */}
      <div className="relative min-h-[430px] md:min-h-[520px] flex items-end">
        {heroImg && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={heroImg}
            alt={`${active.title} backdrop`}
            className="absolute inset-0 h-full w-full object-cover object-center opacity-75 transition-opacity duration-500"
          />
        )}
        <div
          aria-hidden="true"
          className="cv-hero-scrim absolute inset-0"
        />

        {/* Foreground Editorial Content */}
        <div className="relative z-10 w-full p-6 sm:p-8 md:p-12">
          <div className="max-w-2xl space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="red">Featured</Badge>
              <Badge variant="outline">
                {active.mediaType === "series" ? "Series" : "Movie"}
              </Badge>
              {active.year && (
                <span className="text-xs font-medium text-warm-white/85 tabular-nums">
                  {active.year}
                </span>
              )}
              {typeof active.rating === "number" && active.rating > 0 && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-gold tabular-nums">
                  <Star className="h-3.5 w-3.5 fill-gold text-gold" aria-hidden="true" />
                  {active.rating.toFixed(1)}
                </span>
              )}
              {runtime && (
                <span className="text-xs text-muted">{runtime}</span>
              )}
            </div>

            <h1 className="text-3xl font-bold leading-[1.05] text-warm-white sm:text-4xl md:text-5xl">
              {active.title}
            </h1>

            {active.genres.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {active.genres.slice(0, 4).map((genre) => (
                  <Link
                    key={genre}
                    href={`/discover?genre=${encodeURIComponent(genre)}`}
                    className="rounded-full border border-warm-white/15 bg-midnight/65 px-3 py-0.5 text-xs text-warm-white/85 backdrop-blur-sm transition-colors hover:border-cinema-red/70"
                  >
                    {genre}
                  </Link>
                ))}
              </div>
            )}

            {active.overview && (
              <p className="line-clamp-3 max-w-xl text-sm leading-relaxed text-warm-white/80 md:text-base">
                {active.overview}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {active.hasResource && (
                <Link
                  href={watchHref}
                  className={buttonVariants({ variant: "primary", size: "lg" })}
                >
                  <Play className="h-4 w-4 fill-current" />
                  Watch Now
                </Link>
              )}
              <Link
                href={detailHref}
                className={buttonVariants({ variant: "secondary", size: "lg" })}
              >
                <Info className="h-4 w-4" />
                Explore Details
              </Link>
              <Button
                variant="outline"
                size="lg"
                aria-pressed={saved}
                onClick={() => toggleWatchlist(active)}
              >
                <Bookmark className={saved ? "h-4 w-4 fill-cinema-red text-cinema-red" : "h-4 w-4"} />
                {saved ? "Saved" : "Watchlist"}
              </Button>
            </div>
          </div>

          {/* Manual Slide Controls (never auto-hijacks user reading) */}
          {items.length > 1 && (
            <div className="mt-6 flex items-center justify-between border-t border-warm-white/10 pt-4">
              <div className="flex items-center gap-1.5" role="tablist" aria-label="Hero slides">
                {items.slice(0, 6).map((slide, idx) => (
                  <button
                    key={slide.id}
                    type="button"
                    role="tab"
                    aria-selected={idx === index}
                    aria-label={`Show featured title ${slide.title}`}
                    onClick={() => setIndex(idx)}
                    className={`h-2 rounded-full transition-all cursor-pointer ${
                      idx === index
                        ? "w-7 bg-cinema-red"
                        : "w-2 bg-warm-white/30 hover:bg-warm-white/60"
                    }`}
                  />
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Previous featured title"
                  onClick={() =>
                    setIndex((i) => (i - 1 + Math.min(items.length, 6)) % Math.min(items.length, 6))
                  }
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-warm-white/15 bg-midnight/75 text-warm-white hover:border-cinema-red cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Next featured title"
                  onClick={() =>
                    setIndex((i) => (i + 1) % Math.min(items.length, 6))
                  }
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-warm-white/15 bg-midnight/75 text-warm-white hover:border-cinema-red cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
