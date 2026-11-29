"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, ChevronLeft, ChevronRight, Play, Tv, X } from "lucide-react";
import { GenreChip } from "@/components/cinema/GenreChip";
import { Badge } from "@/components/ui/Badge";
import { buttonVariants } from "@/components/ui/Button";
import {
  getAdjacentEpisodes,
  readAllPlaybackProgress,
} from "@/lib/playback/progress-store";
import type { GuestProgressEntry } from "@/components/home/PersonalHomeRails";
import { cn } from "@/lib/utils";
import type { ProviderKey, SeasonSummary } from "@/types/media";

export interface PlayerSeriesDrawerProps {
  provider: ProviderKey;
  subjectId: string;
  detailPath: string;
  seasons: SeasonSummary[];
  currentSeason: number;
  currentEpisode: number;
  autoplayNext: boolean;
  onToggleAutoplayNext: (next: boolean) => void;
  variant?: "inline" | "overlay";
  onCloseOverlay?: () => void;
}

export function PlayerSeriesDrawer({
  provider,
  subjectId,
  detailPath,
  seasons,
  currentSeason,
  currentEpisode,
  autoplayNext,
  onToggleAutoplayNext,
  variant = "inline",
  onCloseOverlay,
}: PlayerSeriesDrawerProps) {
  const [selectedSeason, setSelectedSeason] = useState(currentSeason);
  const [progressMap, setProgressMap] = useState<
    Record<string, GuestProgressEntry>
  >({});

  useEffect(() => {
    setSelectedSeason(currentSeason);
  }, [currentSeason]);

  useEffect(() => {
    const map: Record<string, GuestProgressEntry> = {};
    for (const entry of readAllPlaybackProgress()) {
      if (entry?.item?.subjectId === subjectId && entry.season && entry.episode) {
        map[`s${entry.season}:e${entry.episode}`] = entry;
      }
    }
    setProgressMap(map);
  }, [subjectId, currentSeason, currentEpisode]);

  const activeSeason = useMemo(
    () => seasons.find((s) => s.seasonNumber === selectedSeason) ?? seasons[0],
    [seasons, selectedSeason]
  );

  const adjacent = useMemo(
    () => getAdjacentEpisodes(seasons, currentSeason, currentEpisode),
    [seasons, currentSeason, currentEpisode]
  );

  const makeWatchUrl = (s: number, e: number) => {
    const qs = new URLSearchParams({
      detailPath,
      season: String(s),
      episode: String(e),
    });
    return `/watch/${encodeURIComponent(provider)}/${encodeURIComponent(
      subjectId
    )}?${qs.toString()}`;
  };

  if (!activeSeason) return null;

  const isOverlay = variant === "overlay";

  return (
    <section
      aria-label="Series episodes and playback controls"
      onClick={(e) => e.stopPropagation()}
      className={cn(
        isOverlay
          ? "flex h-full w-full flex-col gap-3.5 overflow-y-auto bg-[#101014]/96 p-4 backdrop-blur-xl sm:p-5"
          : "rounded-xl border border-border/80 bg-charcoal/60 p-3.5 sm:p-5 space-y-3.5"
      )}
    >
      {/* Header Row */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Tv className="h-4 w-4 shrink-0 text-cinema-red" />
            <h2 className="truncate text-sm font-semibold text-warm-white sm:text-base">
              Episodes · S{currentSeason} E{currentEpisode}
            </h2>
          </div>

          {isOverlay && onCloseOverlay && (
            <button
              type="button"
              aria-label="Close episodes panel"
              onClick={onCloseOverlay}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-warm-white hover:bg-white/20 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-white/10 bg-midnight/80 px-3 py-1 text-xs font-medium text-warm-white/90 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoplayNext}
              onChange={(e) => onToggleAutoplayNext(e.target.checked)}
              className="h-3.5 w-3.5 accent-cinema-red cursor-pointer"
            />
            Autoplay Next
          </label>

          {adjacent.prev && (
            <Link
              href={makeWatchUrl(adjacent.prev.season, adjacent.prev.episode)}
              onClick={() => onCloseOverlay?.()}
              className={buttonVariants({
                variant: "secondary",
                size: "sm",
                className: "h-8 px-2.5 text-xs",
              })}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              S{adjacent.prev.season}E{adjacent.prev.episode}
            </Link>
          )}

          {adjacent.next && (
            <Link
              href={makeWatchUrl(adjacent.next.season, adjacent.next.episode)}
              onClick={() => onCloseOverlay?.()}
              className={buttonVariants({
                variant: "primary",
                size: "sm",
                className: "h-8 px-3 text-xs",
              })}
            >
              Next · S{adjacent.next.season}E{adjacent.next.episode}
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>
      </div>

      {/* Season Selector */}
      {seasons.length > 1 && (
        <div
          role="tablist"
          aria-label="Season selector"
          className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5"
        >
          {seasons.map((s) => (
            <GenreChip
              key={s.seasonNumber}
              role="tab"
              aria-selected={s.seasonNumber === activeSeason.seasonNumber}
              label={`Season ${s.seasonNumber}`}
              active={s.seasonNumber === activeSeason.seasonNumber}
              onClick={() => setSelectedSeason(s.seasonNumber)}
            />
          ))}
        </div>
      )}
      {seasons.length === 1 && (
        <div role="tablist" aria-label="Season selector" className="flex flex-wrap gap-1.5">
          {seasons.map((s) => (
            <GenreChip
              key={s.seasonNumber}
              role="tab"
              aria-selected={s.seasonNumber === activeSeason.seasonNumber}
              label={`Season ${s.seasonNumber}`}
              active={s.seasonNumber === activeSeason.seasonNumber}
              onClick={() => setSelectedSeason(s.seasonNumber)}
            />
          ))}
        </div>
      )}

      {/* Compact Episode List */}
      <div
        className={cn(
          isOverlay
            ? "grid grid-cols-1 gap-2"
            : "grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5"
        )}
      >
        {activeSeason.availableEpisodes.map((ep) => {
          const isCurrent =
            activeSeason.seasonNumber === currentSeason && ep === currentEpisode;
          const prog = progressMap[`s${activeSeason.seasonNumber}:e${ep}`];
          const pct =
            prog && prog.durationSeconds > 0
              ? Math.min(
                  100,
                  Math.round((prog.positionSeconds / prog.durationSeconds) * 100)
                )
              : 0;
          const done = Boolean(prog?.completed || pct >= 90);

          return (
            <Link
              key={ep}
              href={makeWatchUrl(activeSeason.seasonNumber, ep)}
              aria-current={isCurrent ? "page" : undefined}
              onClick={() => onCloseOverlay?.()}
              className={cn(
                "flex flex-col justify-between gap-1.5 rounded-lg border px-3 py-2.5 transition-colors",
                isCurrent
                  ? "border-cinema-red bg-cinema-red/15"
                  : "border-white/10 bg-midnight/75 hover:border-white/25 hover:bg-charcoal-elevated"
              )}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-xs font-semibold text-warm-white sm:text-sm">
                  Episode {ep}
                </span>
                {isCurrent ? (
                  <Badge variant="red" className="px-1.5 py-0.5 text-[10px]">
                    Playing
                  </Badge>
                ) : done ? (
                  <Badge variant="success" className="px-1.5 py-0.5 text-[10px]">
                    <CheckCircle2 className="h-3 w-3" />
                  </Badge>
                ) : pct > 0 ? (
                  <span className="text-[10px] font-semibold text-gold tabular-nums">
                    {pct}%
                  </span>
                ) : (
                  <Play className="h-3 w-3 text-muted" />
                )}
              </div>

              {pct > 0 && !done && (
                <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full bg-cinema-red"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              )}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
