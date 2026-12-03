"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Info,
  Play,
  Star,
  X,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/Button";
import { getTitleDetailHref } from "@/components/cinema/PosterCard";
import { useSavedWatchlist } from "@/components/providers/GuestLibraryProvider";
import { cn, formatRuntimeFromSeconds } from "@/lib/utils";
import type { MovieCard } from "@/types/media";

type HeroSlideItem = MovieCard & { trailerUrl?: string };

const HERO_AUTO_ROTATE_MS = 6500;

export function HeroSpotlight({ items }: { items: HeroSlideItem[] }) {
  const { isSaved, toggleWatchlist } = useSavedWatchlist();
  const slides = items.slice(0, 6);
  const [index, setIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isInView, setIsInView] = useState(true);
  const [trailerOpen, setTrailerOpen] = useState(false);
  const sectionRef = useRef<HTMLElement | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  const count = slides.length;
  const safeIndex = count > 0 ? index % count : 0;
  const active = count > 0 ? slides[safeIndex]! : null;

  const goNext = useCallback(() => {
    if (count <= 1) return;
    setIndex((i) => (i + 1) % count);
  }, [count]);

  const goPrev = useCallback(() => {
    if (count <= 1) return;
    setIndex((i) => (i - 1 + count) % count);
  }, [count]);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setIsInView(entry.isIntersecting);
      },
      { threshold: 0.05 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Accessible auto-rotation: pauses on hover/focus/modal/hidden/offscreen and honors prefers-reduced-motion
  useEffect(() => {
    if (count <= 1 || isPaused || trailerOpen || !isInView) return;
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (prefersReducedMotion) return;

    const timer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      setIndex((i) => (i + 1) % count);
    }, HERO_AUTO_ROTATE_MS);

    return () => window.clearInterval(timer);
  }, [count, isPaused, trailerOpen, isInView]);

  useEffect(() => {
    if (!trailerOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setTrailerOpen(false);
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [trailerOpen]);

  if (!active) return null;

  const detailHref = getTitleDetailHref(active);
  const watchHref = `/watch/${encodeURIComponent(active.provider)}/${encodeURIComponent(active.subjectId)}${
    active.detailPath ? `?detailPath=${encodeURIComponent(active.detailPath)}` : ""
  }`;
  const saved = isSaved(active.id);
  const runtime = formatRuntimeFromSeconds(active.durationSeconds);
  const heroImg = active.backdropUrl || active.posterUrl;
  const validTrailerUrl =
    active.trailerUrl && active.trailerUrl.startsWith("https://")
      ? active.trailerUrl
      : null;

  return (
    <section
      ref={sectionRef}
      aria-label="Featured spotlight"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={() => setIsPaused(false)}
      onTouchStart={(e) => {
        touchStartXRef.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        if (touchStartXRef.current === null || count <= 1) return;
        const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
        const delta = endX - touchStartXRef.current;
        touchStartXRef.current = null;
        if (Math.abs(delta) > 48) {
          if (delta < 0) goNext();
          else goPrev();
        }
      }}
      className="relative -mx-4 overflow-hidden bg-charcoal md:mx-0 md:rounded-3xl md:border md:border-border/80 md:shadow-2xl"
    >
      {/* Artwork Stage */}
      <div className="relative flex min-h-[470px] sm:min-h-[510px] md:min-h-[540px] lg:min-h-[580px] items-end">
        {heroImg ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={active.id}
            src={heroImg}
            alt={`${active.title} backdrop`}
            fetchPriority={safeIndex === 0 ? "high" : "auto"}
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover object-[50%_20%]"
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(201,29,46,0.28),rgba(11,11,13,0.96)_68%)]"
          />
        )}

        <div aria-hidden="true" className="cv-hero-scrim absolute inset-0" />

        {/* Desktop & Tablet Prev/Next Arrows */}
        {count > 1 && (
          <>
            <button
              type="button"
              aria-label="Previous featured title"
              onClick={goPrev}
              className="hidden sm:inline-flex absolute left-4 top-1/2 z-20 h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-warm-white/15 bg-midnight/65 text-warm-white backdrop-blur-md transition hover:border-cinema-red hover:bg-midnight/90 cursor-pointer"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              aria-label="Next featured title"
              onClick={goNext}
              className="hidden sm:inline-flex absolute right-4 top-1/2 z-20 h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-warm-white/15 bg-midnight/65 text-warm-white backdrop-blur-md transition hover:border-cinema-red hover:bg-midnight/90 cursor-pointer"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </>
        )}

        {/* Foreground Editorial Content */}
        <div className="relative z-10 w-full px-5 pb-6 pt-28 sm:px-8 sm:pb-8 md:px-14 md:pb-10">
          <div className="max-w-2xl space-y-3 sm:space-y-4">
            {/* Media Type + Genre Pills + Gold Rating */}
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <span className="inline-flex items-center gap-1 rounded-md border border-warm-white/15 bg-midnight/90 px-2 py-0.5 text-[10px] font-bold tracking-widest text-warm-white uppercase">
                <span className="h-1.5 w-1.5 rounded-full bg-cinema-red" />
                {active.mediaType === "series" ? "Series" : "Movie"}
              </span>

              {active.genres.slice(0, 3).map((genre) => (
                <Link
                  key={genre}
                  href={`/discover?genre=${encodeURIComponent(genre)}`}
                  className="rounded-full bg-cinema-red/90 px-2.5 py-0.5 text-[10px] sm:text-[11px] font-bold tracking-wide text-white uppercase transition-colors hover:bg-cinema-red-hover"
                >
                  {genre}
                </Link>
              ))}

              {typeof active.rating === "number" && active.rating > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-gold/30 bg-midnight/92 px-2.5 py-0.5 text-xs font-bold text-gold tabular-nums">
                  <Star className="h-3 w-3 fill-gold text-gold" aria-hidden="true" />
                  {active.rating.toFixed(1)}
                </span>
              )}
            </div>

            <h1 className="font-display text-2xl font-bold leading-[1.08] text-warm-white sm:text-4xl lg:text-5xl">
              {active.title}
            </h1>

            {/* Year & Runtime */}
            {(active.year || runtime) && (
              <div className="flex flex-wrap items-center gap-2.5 text-xs sm:text-sm font-medium text-warm-white/80 tabular-nums">
                {active.year && <span>{active.year}</span>}
                {active.year && runtime && <span aria-hidden="true">·</span>}
                {runtime && <span>{runtime}</span>}
              </div>
            )}

            {/* Overview (shown comfortably on larger viewports matching reference desktop vs crisp mobile) */}
            {active.overview && (
              <p className="hidden sm:line-clamp-3 max-w-xl text-sm leading-relaxed text-warm-white/80 md:text-base">
                {active.overview}
              </p>
            )}

            {/* Primary & Secondary Actions */}
            <div className="flex flex-wrap items-center gap-2 pt-1 sm:gap-3">
              {active.hasResource && (
                <Link
                  href={watchHref}
                  className={cn(
                    buttonVariants({ variant: "primary", size: "lg" }),
                    "h-10 sm:h-11 px-4 sm:px-7 text-xs sm:text-sm md:text-base font-semibold whitespace-nowrap"
                  )}
                >
                  <Play className="h-3.5 w-3.5 sm:h-4 sm:w-4 fill-current" />
                  Watch Now
                </Link>
              )}

              {validTrailerUrl ? (
                <Button
                  variant="secondary"
                  size="lg"
                  onClick={() => setTrailerOpen(true)}
                  className="h-10 sm:h-11 px-4 sm:px-6 text-xs sm:text-sm md:text-base bg-charcoal/95 whitespace-nowrap"
                >
                  <Play className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                  Trailer
                </Button>
              ) : (
                <Link
                  href={detailHref}
                  className={cn(
                    buttonVariants({ variant: "secondary", size: "lg" }),
                    "h-10 sm:h-11 px-3.5 sm:px-6 text-xs sm:text-sm md:text-base bg-charcoal/95 whitespace-nowrap"
                  )}
                >
                  <Info className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                  Explore Details
                </Link>
              )}

              <Button
                variant="outline"
                size="icon"
                aria-label={saved ? "Remove from watchlist" : "Add to watchlist"}
                aria-pressed={saved}
                onClick={() => toggleWatchlist(active)}
                className="h-10 w-10 sm:h-11 sm:w-11 shrink-0 border-warm-white/20 bg-midnight/90"
              >
                <Bookmark
                  className={cn(
                    "h-4 w-4",
                    saved && "fill-cinema-red text-cinema-red"
                  )}
                />
              </Button>
            </div>
          </div>

          {/* Bottom Centered Carousel Slide Dots */}
          {count > 1 && (
            <div
              className="mt-5 flex items-center justify-center gap-1.5 sm:mt-7"
              role="tablist"
              aria-label="Hero slides"
            >
              {slides.map((slide, idx) => (
                <button
                  key={slide.id}
                  type="button"
                  role="tab"
                  aria-selected={idx === safeIndex}
                  aria-label={`Show featured title ${slide.title}`}
                  onClick={() => setIndex(idx)}
                  className={cn(
                    "h-1.5 rounded-full transition-all duration-300 cursor-pointer",
                    idx === safeIndex
                      ? "w-7 bg-cinema-red"
                      : "w-1.5 bg-warm-white/35 hover:bg-warm-white/65"
                  )}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Real Trailer Modal (only opens when active item provides a verified trailerUrl) */}
      {trailerOpen && validTrailerUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${active.title} trailer`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setTrailerOpen(false);
          }}
        >
          <div className="relative w-full max-w-3xl overflow-hidden rounded-2xl border border-border-strong bg-midnight shadow-2xl">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <p className="truncate font-display text-sm font-semibold text-warm-white">
                {active.title} — Official Trailer
              </p>
              <button
                type="button"
                aria-label="Close trailer"
                onClick={() => setTrailerOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-charcoal text-warm-white hover:border-cinema-red cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <video
              src={validTrailerUrl}
              controls
              autoPlay
              playsInline
              className="aspect-video w-full bg-black object-contain"
            />
          </div>
        </div>
      )}
    </section>
  );
}
