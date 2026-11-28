"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, ChevronLeft, ChevronRight, Play, Tv } from "lucide-react";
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
}: PlayerSeriesDrawerProps) {
  const [selectedSeason, setSelectedSeason] = useState(currentSeason);
  const [progressMap, setProgressMap] = useState<Record<string, GuestProgressEntry>>({});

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

  return (
    <section
      aria-label="Series episodes and playback controls"
      className="rounded-2xl border border-border bg-charcoal p-5 md:p-6 space-y-5"
    >
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="space-y-1">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-warm-white">
            <Tv className="h-4 w-4 text-cinema-red" />
            Episodes · Now Playing S{currentSeason} E{currentEpisode}
          </h2>
          <p className="text-xs text-muted">
            Select a season or jump between verified playable episodes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Autoplay Next Toggle (default OFF per PRD) */}
          <label className="inline-flex min-h-9 items-center gap-2 rounded-full border border-border bg-midnight px-3.5 py-1 text-xs font-medium text-warm-white cursor-pointer select-none">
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
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev (S{adjacent.prev.season}E{adjacent.prev.episode})
            </Link>
          )}
          {adjacent.next && (
            <Link
              href={makeWatchUrl(adjacent.next.season, adjacent.next.episode)}
              className={buttonVariants({ variant: "primary", size: "sm" })}
            >
              Next (S{adjacent.next.season}E{adjacent.next.episode})
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>
      </div>

      {/* Season Selector */}
      <div role="tablist" aria-label="Season selector" className="flex flex-wrap gap-2">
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

      {/* Episode List */}
      <div className="grid gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
        {activeSeason.availableEpisodes.map((ep) => {
          const isCurrent =
            activeSeason.seasonNumber === currentSeason && ep === currentEpisode;
          const prog = progressMap[`s${activeSeason.seasonNumber}:e${ep}`];
          const pct =
            prog && prog.durationSeconds > 0
              ? Math.min(100, Math.round((prog.positionSeconds / prog.durationSeconds) * 100))
              : 0;
          const done = Boolean(prog?.completed || pct >= 90);

          return (
            <Link
              key={ep}
              href={makeWatchUrl(activeSeason.seasonNumber, ep)}
              aria-current={isCurrent ? "page" : undefined}
              className={cn(
                "flex flex-col justify-between gap-2.5 rounded-xl border p-3.5 transition-colors",
                isCurrent
                  ? "border-cinema-red bg-cinema-red/15"
                  : "border-border bg-midnight/80 hover:border-border-strong hover:bg-charcoal-elevated"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-warm-white">
                  Episode {ep}
                </span>
                {isCurrent ? (
                  <Badge variant="red">Playing</Badge>
                ) : done ? (
                  <Badge variant="success">
                    <CheckCircle2 className="h-3 w-3" />
                    Watched
                  </Badge>
                ) : pct > 0 ? (
                  <Badge variant="gold">{pct}%</Badge>
                ) : (
                  <Play className="h-3.5 w-3.5 text-muted" />
                )}
              </div>

              {pct > 0 && !done && (
                <div className="h-1 w-full overflow-hidden rounded-full bg-charcoal">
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
