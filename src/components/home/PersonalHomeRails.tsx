"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PosterCard } from "@/components/cinema/PosterCard";
import { MovieRail } from "@/components/cinema/MovieRail";
import { useGuestLibrary } from "@/components/providers/GuestLibraryProvider";
import type { MovieCard } from "@/types/media";

export const GUEST_PROGRESS_KEY = "chinnuverse_progress_v1";

export interface GuestProgressEntry {
  key: string;
  item: MovieCard;
  positionSeconds: number;
  durationSeconds: number;
  season?: number;
  episode?: number;
  updatedAt: string;
  completed?: boolean;
}

export function ContinueWatchingRail() {
  const [entries, setEntries] = useState<GuestProgressEntry[]>([]);

  const loadProgress = () => {
    try {
      const raw = localStorage.getItem(GUEST_PROGRESS_KEY);
      if (!raw) {
        setEntries([]);
        return;
      }
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;
      const active = parsed
        .filter(
          (e: GuestProgressEntry) =>
            e?.item?.subjectId &&
            !e.completed &&
            e.positionSeconds > 0 &&
            e.durationSeconds > 0
        )
        .sort((a: GuestProgressEntry, b: GuestProgressEntry) =>
          (b.updatedAt || "").localeCompare(a.updatedAt || "")
        )
        .slice(0, 10);
      setEntries(active);
    } catch {
      // Ignore malformed storage
    }
  };

  useEffect(() => {
    loadProgress();
    const onUpdated = () => loadProgress();
    window.addEventListener("chinnuverse:progress-updated", onUpdated);
    return () =>
      window.removeEventListener("chinnuverse:progress-updated", onUpdated);
  }, []);

  if (entries.length === 0) return null;

  return (
    <section aria-label="Continue Watching" className="space-y-4">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-warm-white md:text-2xl">
            Continue Watching
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            Pick up right where you left off
          </p>
        </div>
        <Link
          href="/continue-watching"
          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-charcoal px-3.5 py-1.5 text-xs font-medium text-warm-white transition-colors hover:border-cinema-red/60 hover:text-gold"
        >
          See all
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 md:mx-0 md:px-0">
        {entries.map((entry) => {
          const pct = Math.min(
            99,
            Math.max(1, (entry.positionSeconds / entry.durationSeconds) * 100)
          );
          return (
            <div
              key={entry.key}
              className="w-[44%] shrink-0 snap-start sm:w-[30%] md:w-[23%] lg:w-[18.8%]"
            >
              <PosterCard item={entry.item} progressPercent={pct} />
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function PersonalHomeRails() {
  const { watchlist, hydrated } = useGuestLibrary();

  return (
    <>
      <ContinueWatchingRail />
      {hydrated && watchlist.length > 0 && (
        <MovieRail
          title="From Your Watchlist"
          subtitle="Saved titles ready to watch"
          items={watchlist.slice(0, 10)}
          seeAllHref="/watchlist"
        />
      )}
    </>
  );
}
