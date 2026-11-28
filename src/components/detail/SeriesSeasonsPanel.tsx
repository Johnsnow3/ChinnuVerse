"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Download, Info, Play, Tv } from "lucide-react";
import { GenreChip } from "@/components/cinema/GenreChip";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonVariants } from "@/components/ui/Button";
import { DownloadManagerModal } from "@/components/downloads/DownloadManagerModal";
import {
  GUEST_PROGRESS_KEY,
  type GuestProgressEntry,
} from "@/components/home/PersonalHomeRails";
import { cn } from "@/lib/utils";
import type { MovieCard, ProviderKey, SeasonSummary } from "@/types/media";

export interface SeriesSeasonsPanelProps {
  provider: ProviderKey;
  subjectId: string;
  detailPath?: string;
  seasons: SeasonSummary[];
  initialSeason?: number;
  seriesItem?: MovieCard;
}

export function SeriesSeasonsPanel({
  provider,
  subjectId,
  detailPath,
  seasons,
  initialSeason,
  seriesItem,
}: SeriesSeasonsPanelProps) {
  const [selectedSeasonNum, setSelectedSeasonNum] = useState<number>(
    initialSeason ?? seasons[0]?.seasonNumber ?? 1
  );
  const [downloadEpisode, setDownloadEpisode] = useState<{
    season: number;
    episode: number;
  } | null>(null);
  const [progressByEpisode, setProgressByEpisode] = useState<
    Record<string, GuestProgressEntry>
  >({});

  useEffect(() => {
    try {
      const raw = localStorage.getItem(GUEST_PROGRESS_KEY);
      if (!raw) return;
      const list = JSON.parse(raw);
      if (!Array.isArray(list)) return;
      const map: Record<string, GuestProgressEntry> = {};
      for (const entry of list as GuestProgressEntry[]) {
        if (entry?.item?.subjectId === subjectId && entry.season && entry.episode) {
          map[`s${entry.season}:e${entry.episode}`] = entry;
        }
      }
      setProgressByEpisode(map);
    } catch {
      // Ignore storage failures
    }
  }, [subjectId]);

  const activeSeason = useMemo(
    () =>
      seasons.find((s) => s.seasonNumber === selectedSeasonNum) ?? seasons[0],
    [seasons, selectedSeasonNum]
  );

  if (!activeSeason) {
    return (
      <section className="rounded-2xl border border-border bg-charcoal p-6 text-sm text-muted">
        Season and episode data is not currently available from the provider.
      </section>
    );
  }

  const hasSparseGaps =
    activeSeason.maxEpisodes > activeSeason.availableEpisodes.length &&
    activeSeason.availableEpisodes.length > 0;

  const buildWatchUrl = (seasonNum: number, episodeNum: number) => {
    const qs = new URLSearchParams();
    if (detailPath) qs.set("detailPath", detailPath);
    qs.set("season", String(seasonNum));
    qs.set("episode", String(episodeNum));
    return `/watch/${encodeURIComponent(provider)}/${encodeURIComponent(
      subjectId
    )}?${qs.toString()}`;
  };

  return (
    <section aria-label="Seasons and episodes" className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-semibold text-warm-white md:text-2xl">
            <Tv className="h-5 w-5 text-cinema-red" />
            Seasons & Episodes
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Season {activeSeason.seasonNumber} ·{" "}
            {activeSeason.availableEpisodes.length} available{" "}
            {activeSeason.availableEpisodes.length === 1 ? "episode" : "episodes"}
            {activeSeason.resolutions.length > 0
              ? ` · up to ${Math.max(...activeSeason.resolutions)}p`
              : ""}
          </p>
        </div>

        {/* Season Selector */}
        <div
          role="tablist"
          aria-label="Season selector"
          className="flex flex-wrap gap-2"
        >
          {seasons.map((season) => (
            <GenreChip
              key={season.seasonNumber}
              role="tab"
              aria-selected={season.seasonNumber === activeSeason.seasonNumber}
              label={`Season ${season.seasonNumber}`}
              active={season.seasonNumber === activeSeason.seasonNumber}
              onClick={() => setSelectedSeasonNum(season.seasonNumber)}
            />
          ))}
        </div>
      </div>

      {hasSparseGaps && (
        <div className="flex items-center gap-2 rounded-xl border border-border bg-charcoal/80 px-4 py-2.5 text-xs text-muted">
          <Info className="h-4 w-4 shrink-0 text-gold" />
          <span>
            Showing {activeSeason.availableEpisodes.length} verified playable episodes out of {activeSeason.maxEpisodes} in Season {activeSeason.seasonNumber} (unavailable slots omitted).
          </span>
        </div>
      )}

      {/* Episode Cards (no fabricated titles/thumbnails) */}
      {activeSeason.availableEpisodes.length === 0 ? (
        <div className="rounded-xl border border-border bg-charcoal p-6 text-sm text-muted">
          No playable episodes were returned for Season {activeSeason.seasonNumber}.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {activeSeason.availableEpisodes.map((epNum) => {
            const epKey = `s${activeSeason.seasonNumber}:e${epNum}`;
            const prog = progressByEpisode[epKey];
            const pct =
              prog && prog.durationSeconds > 0
                ? Math.min(100, Math.round((prog.positionSeconds / prog.durationSeconds) * 100))
                : 0;
            const isDone = Boolean(prog?.completed || pct >= 90);

            return (
              <div
                key={epKey}
                className={cn(
                  "flex flex-col justify-between gap-3 rounded-xl border bg-charcoal p-4 transition-colors hover:border-cinema-red/60",
                  isDone ? "border-success/35" : "border-border"
                )}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-semibold text-warm-white">
                      Season {activeSeason.seasonNumber} · Episode {epNum}
                    </span>
                    {isDone ? (
                      <Badge variant="success">
                        <CheckCircle2 className="h-3 w-3" />
                        Watched
                      </Badge>
                    ) : pct > 0 ? (
                      <Badge variant="gold">{pct}%</Badge>
                    ) : (
                      <Badge variant="outline">S{activeSeason.seasonNumber}E{epNum}</Badge>
                    )}
                  </div>

                  {pct > 0 && !isDone && (
                    <div className="h-1 w-full overflow-hidden rounded-full bg-midnight">
                      <div
                        className="h-full bg-cinema-red"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-muted">
                    {activeSeason.resolutions.length > 0
                      ? activeSeason.resolutions.map((r) => `${r}p`).join(" · ")
                      : "Standard stream"}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {detailPath && (
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-9 w-9"
                        aria-label={`Download Season ${activeSeason.seasonNumber} Episode ${epNum}`}
                        onClick={() =>
                          setDownloadEpisode({
                            season: activeSeason.seasonNumber,
                            episode: epNum,
                          })
                        }
                      >
                        <Download className="h-3.5 w-3.5 text-gold" />
                      </Button>
                    )}
                    <Link
                      href={buildWatchUrl(activeSeason.seasonNumber, epNum)}
                      className={buttonVariants({
                        variant: "primary",
                        size: "sm",
                      })}
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      {pct > 0 && !isDone ? "Resume" : "Play"}
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {downloadEpisode && (
        <DownloadManagerModal
          open
          onClose={() => setDownloadEpisode(null)}
          item={
            seriesItem ?? {
              id: `${provider}:${subjectId}`,
              provider,
              providerId: subjectId,
              subjectId,
              detailPath,
              title: `Series #${subjectId}`,
              genres: [],
              mediaType: "series",
              hasResource: true,
            }
          }
          season={downloadEpisode.season}
          episode={downloadEpisode.episode}
        />
      )}
    </section>
  );
}
