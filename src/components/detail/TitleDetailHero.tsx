"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Bookmark,
  Check,
  Clock,
  Download,
  Film,
  Play,
  Star,
  Subtitles,
  X,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/Button";
import { DownloadManagerModal } from "@/components/downloads/DownloadManagerModal";
import { BackButton } from "@/components/navigation/BackButton";
import { ShareRow } from "@/components/detail/ShareRow";
import { useGuestLibrary } from "@/components/providers/GuestLibraryProvider";
import {
  GUEST_PROGRESS_KEY,
  type GuestProgressEntry,
} from "@/components/home/PersonalHomeRails";
import { cn, formatRuntimeFromSeconds } from "@/lib/utils";
import type { DownloadVariant, ProviderKey, TitleDetails } from "@/types/media";

export interface TitleDetailHeroProps {
  details: TitleDetails;
  defaultSeason?: number;
  defaultEpisode?: number;
  playable?: boolean;
  downloads?: DownloadVariant[];
  downloadProvider?: ProviderKey;
}

function formatTimeMinutes(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = Math.floor(sec % 60);
  return `${mins}:${String(rem).padStart(2, "0")}`;
}

export function TitleDetailHero({
  details,
  defaultSeason = 0,
  defaultEpisode = 0,
  playable = true,
  downloads,
  downloadProvider,
}: TitleDetailHeroProps) {
  const { isSaved, toggleWatchlist, isWatched, toggleWatched } =
    useGuestLibrary();

  const [posterErr, setPosterErr] = useState(false);
  const [trailerOpen, setTrailerOpen] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [resumeEntry, setResumeEntry] = useState<GuestProgressEntry | null>(
    null
  );

  useEffect(() => {
    try {
      const raw = localStorage.getItem(GUEST_PROGRESS_KEY);
      if (!raw) return;
      const list = JSON.parse(raw);
      if (!Array.isArray(list)) return;
      const matches = list
        .filter(
          (e: GuestProgressEntry) =>
            e?.item?.subjectId === details.subjectId &&
            e.positionSeconds > 0 &&
            !e.completed
        )
        .sort((a: GuestProgressEntry, b: GuestProgressEntry) =>
          (b.updatedAt || "").localeCompare(a.updatedAt || "")
        );
      if (matches[0]) setResumeEntry(matches[0]);
    } catch {
      // Ignore storage errors
    }
  }, [details.subjectId]);

  useEffect(() => {
    if (!trailerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setTrailerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [trailerOpen]);

  const saved = isSaved(details.id);
  const watched = isWatched(details.id);
  const runtime = formatRuntimeFromSeconds(details.durationSeconds);
  const backdrop = details.backdropUrl || details.posterUrl;

  const targetSeason =
    resumeEntry?.season ?? (details.mediaType === "series" ? defaultSeason : 0);
  const targetEpisode =
    resumeEntry?.episode ??
    (details.mediaType === "series" ? defaultEpisode : 0);

  const watchParams = new URLSearchParams();
  if (details.detailPath) watchParams.set("detailPath", details.detailPath);
  if (details.mediaType === "series") {
    watchParams.set("season", String(Math.max(1, targetSeason)));
    watchParams.set("episode", String(Math.max(1, targetEpisode)));
  }

  const watchHref = `/watch/${encodeURIComponent(details.provider)}/${encodeURIComponent(
    details.subjectId
  )}?${watchParams.toString()}`;

  const canonicalPath = `/${
    details.mediaType === "series" ? "series" : "movie"
  }/jsmoviebox/${encodeURIComponent(details.subjectId)}`;

  const canWatch = details.hasResource && playable && !details.isForbidden;
  const hasDownloads = Boolean(downloads && downloads.length > 0);

  const watchLabel = (() => {
    if (!canWatch) return "Source Unavailable";
    if (resumeEntry) {
      if (details.mediaType === "series" && resumeEntry.season && resumeEntry.episode) {
        return `Resume S${resumeEntry.season} · E${resumeEntry.episode}`;
      }
      return `Resume (${formatTimeMinutes(resumeEntry.positionSeconds)})`;
    }
    if (details.mediaType === "series") {
      return `Watch S${Math.max(1, defaultSeason)} · E${Math.max(1, defaultEpisode)}`;
    }
    return "Watch Now";
  })();

  return (
    <>
      <section className="relative overflow-hidden rounded-2xl border border-border bg-[#0D0D11]">
        {/* Atmospheric Wide Backdrop */}
        <div className="relative h-48 sm:h-64 md:h-80 w-full overflow-hidden">
          {backdrop ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={backdrop}
              alt=""
              aria-hidden="true"
              className="h-full w-full object-cover object-center opacity-55"
            />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-cinema-red/20 via-charcoal to-midnight" />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#0D0D11] via-[#0D0D11]/55 to-black/45"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#0D0D11]/85 via-transparent to-transparent"
          />

          <div className="absolute left-4 top-4 sm:left-6 sm:top-6 z-10">
            <BackButton fallbackHref="/" label="Back" />
          </div>
        </div>

        {/* Overlapping Poster + Metadata Split matching Reference Image 3 */}
        <div className="relative z-10 -mt-20 sm:-mt-28 md:-mt-32 space-y-5 px-4 pb-5 sm:px-7 sm:pb-7">
          <div className="grid grid-cols-[106px_minmax(0,1fr)] min-[420px]:grid-cols-[128px_minmax(0,1fr)] md:grid-cols-[210px_minmax(0,1fr)] lg:grid-cols-[235px_minmax(0,1fr)] items-end gap-4 sm:gap-6">
            {/* Poster Frame */}
            <div className="aspect-[2/3] w-full overflow-hidden rounded-xl border border-warm-white/15 bg-midnight shadow-2xl">
              {!details.posterUrl || posterErr ? (
                <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-3 text-center">
                  <Film className="h-8 w-8 text-cinema-red" />
                  <span className="line-clamp-2 text-[11px] text-muted">
                    {details.title}
                  </span>
                </div>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={details.posterUrl}
                  alt={`${details.title} poster`}
                  onError={() => setPosterErr(true)}
                  className="h-full w-full object-cover"
                />
              )}
            </div>

            {/* Right Metadata Column */}
            <div className="min-w-0 space-y-2.5 sm:space-y-3 pb-1">
              <h1 className="font-display text-xl min-[400px]:text-2xl sm:text-3xl lg:text-4xl font-bold leading-tight text-warm-white">
                {details.title}
              </h1>

              {details.genres.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {details.genres.slice(0, 4).map((genre) => (
                    <Link
                      key={genre}
                      href={`/discover?genre=${encodeURIComponent(genre)}`}
                      className="rounded-full border border-border-strong bg-charcoal/90 px-2.5 py-0.5 text-[11px] font-medium text-warm-white/90 transition-colors hover:border-cinema-red/70"
                    >
                      {genre}
                    </Link>
                  ))}
                </div>
              )}

              {/* Metadata line: rating, year, runtime ONLY when verified real data exists */}
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-warm-white/90">
                {typeof details.rating === "number" && details.rating > 0 && (
                  <span className="inline-flex items-center gap-1 font-semibold tabular-nums">
                    <Star className="h-3.5 w-3.5 fill-gold text-gold" aria-hidden="true" />
                    <span className="text-warm-white">{details.rating.toFixed(1)}</span>
                    <span className="text-xs text-muted">/ 10</span>
                  </span>
                )}
                {details.year && (
                  <>
                    {typeof details.rating === "number" && details.rating > 0 && (
                      <span className="text-border-strong" aria-hidden="true">|</span>
                    )}
                    <span className="tabular-nums text-muted">{details.year}</span>
                  </>
                )}
                {runtime && (
                  <>
                    {(details.year ||
                      (typeof details.rating === "number" && details.rating > 0)) && (
                      <span className="text-border-strong" aria-hidden="true">|</span>
                    )}
                    <span className="inline-flex items-center gap-1 text-muted">
                      <Clock className="h-3.5 w-3.5 text-muted-2 md:inline hidden" aria-hidden="true" />
                      {runtime}
                    </span>
                  </>
                )}
                {details.country && (
                  <>
                    <span className="text-border-strong hidden sm:inline" aria-hidden="true">|</span>
                    <span className="hidden sm:inline text-muted">{details.country}</span>
                  </>
                )}
              </div>

              {/* Desktop Synopsis inline inside right info column */}
              <p className="hidden md:block max-w-3xl text-sm lg:text-base leading-relaxed text-warm-white/80">
                {details.overview ||
                  "Synopsis is not provided by the upstream catalog for this title."}
              </p>
            </div>
          </div>

          {/* Mobile Synopsis below poster+title lockup for comfortable line width */}
          <p className="md:hidden text-sm leading-relaxed text-warm-white/80">
            {details.overview ||
              "Synopsis is not provided by the upstream catalog for this title."}
          </p>

          {/* Action Hierarchy matching Reference Image 3 */}
          <div className="space-y-2.5">
            {/* Row 1: Primary Watch Now + Secondary Watch Trailer */}
            <div className="grid grid-cols-1 min-[340px]:grid-cols-2 sm:flex sm:flex-wrap gap-2.5">
              {canWatch ? (
                <Link
                  href={watchHref}
                  className={buttonVariants({
                    variant: "primary",
                    size: "lg",
                    className: "w-full sm:w-auto",
                  })}
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>{watchLabel}</span>
                </Link>
              ) : (
                <Button variant="secondary" size="lg" disabled className="w-full sm:w-auto">
                  <AlertCircle className="h-4 w-4 text-warning" />
                  <span>{watchLabel}</span>
                </Button>
              )}

              {details.trailerUrl && (
                <Button
                  variant="secondary"
                  size="lg"
                  onClick={() => setTrailerOpen(true)}
                  className="w-full sm:w-auto border-border-strong bg-charcoal hover:border-warm-white/40"
                >
                  <Play className="h-4 w-4" />
                  <span>Watch Trailer</span>
                </Button>
              )}
            </div>

            {/* Row 2: Utility Controls (Add to Watchlist / Mark Watched / Download) */}
            <div className="grid grid-cols-3 gap-1.5 sm:flex sm:flex-wrap sm:gap-2">
              <Button
                variant={saved ? "outline" : "secondary"}
                size="md"
                aria-label={saved ? "In Watchlist" : "Add to Watchlist"}
                aria-pressed={saved}
                onClick={() => toggleWatchlist(details)}
                className={cn(
                  "h-10 rounded-xl px-2 sm:px-3.5 gap-1.5 text-[11px] sm:text-xs font-medium",
                  saved && "border-cinema-red/70 bg-cinema-red/12 text-warm-white"
                )}
              >
                <Bookmark
                  className={cn(
                    "h-3.5 w-3.5 shrink-0",
                    saved && "fill-cinema-red text-cinema-red"
                  )}
                />
                <span className="min-[430px]:hidden">
                  {saved ? "Saved" : "Watchlist"}
                </span>
                <span className="hidden min-[430px]:inline whitespace-nowrap">
                  {saved ? "In Watchlist" : "Add to Watchlist"}
                </span>
              </Button>

              <Button
                variant={watched ? "outline" : "secondary"}
                size="md"
                aria-label={watched ? "Watched" : "Mark Watched"}
                aria-pressed={watched}
                onClick={() => toggleWatched(details)}
                className={cn(
                  "h-10 rounded-xl px-2 sm:px-3.5 gap-1.5 text-[11px] sm:text-xs font-medium",
                  watched && "border-success/60 bg-success/12 text-warm-white"
                )}
              >
                <Check
                  className={cn(
                    "h-3.5 w-3.5 shrink-0",
                    watched ? "text-success" : "text-cinema-red"
                  )}
                />
                <span className="min-[430px]:hidden">Watched</span>
                <span className="hidden min-[430px]:inline whitespace-nowrap">
                  {watched ? "Watched" : "Mark Watched"}
                </span>
              </Button>

              {hasDownloads ? (
                <Button
                  variant="secondary"
                  size="md"
                  aria-label="Download"
                  onClick={() => setDownloadOpen(true)}
                  className="h-10 rounded-xl px-2 sm:px-3.5 gap-1.5 text-[11px] sm:text-xs font-medium"
                >
                  <Download className="h-3.5 w-3.5 shrink-0 text-warm-white" />
                  <span className="whitespace-nowrap">Download</span>
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  size="md"
                  aria-label="Unavailable"
                  disabled
                  title="Download unavailable for this title right now"
                  className="h-10 rounded-xl px-2 sm:px-3.5 gap-1.5 text-[11px] sm:text-xs font-medium"
                >
                  <Download className="h-3.5 w-3.5 shrink-0 text-muted" />
                  <span className="whitespace-nowrap">Unavailable</span>
                </Button>
              )}
            </div>
          </div>

          {!canWatch && (
            <p className="text-xs text-warning">
              No authorized stream source is currently exposed for this title. Metadata and recommendations remain available below.
            </p>
          )}

          {/* Share Row matching Reference Image 3 */}
          <ShareRow
            title={details.title}
            canonicalPath={canonicalPath}
            description={details.overview}
          />

          {/* Subtitle Languages Summary */}
          {details.subtitleLanguages &&
            details.subtitleLanguages.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 border-t border-warm-white/10 pt-3.5 text-xs text-muted">
                <span className="mr-1 inline-flex items-center gap-1.5 font-medium text-warm-white/90">
                  <Subtitles className="h-3.5 w-3.5 text-cinema-red" />
                  Subtitles:
                </span>
                {details.subtitleLanguages.slice(0, 8).map((lang) => (
                  <span
                    key={lang}
                    className="rounded-md bg-midnight/85 px-2 py-0.5 text-[11px] text-muted"
                  >
                    {lang}
                  </span>
                ))}
                {details.subtitleLanguages.length > 8 && (
                  <span className="text-[11px] text-muted-2">
                    +{details.subtitleLanguages.length - 8} more
                  </span>
                )}
              </div>
            )}
        </div>
      </section>

      {/* Trailer Modal */}
      {trailerOpen && details.trailerUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${details.title} trailer`}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-midnight/90 p-4 backdrop-blur-md"
          onClick={(e) => {
            if (e.target === e.currentTarget) setTrailerOpen(false);
          }}
        >
          <div className="relative w-full max-w-4xl overflow-hidden rounded-2xl border border-border-strong bg-charcoal shadow-2xl">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <span className="text-sm font-semibold text-warm-white">
                {details.title} — Trailer
              </span>
              <button
                type="button"
                aria-label="Close trailer"
                onClick={() => setTrailerOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-midnight text-warm-white hover:border-cinema-red cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="aspect-video w-full bg-midnight">
              <video
                src={details.trailerUrl}
                poster={details.trailerCoverUrl}
                controls
                playsInline
                className="h-full w-full"
              />
            </div>
          </div>
        </div>
      )}

      <DownloadManagerModal
        open={downloadOpen}
        onClose={() => setDownloadOpen(false)}
        item={details}
        season={details.mediaType === "series" ? defaultSeason : 0}
        episode={details.mediaType === "series" ? defaultEpisode : 0}
        initialVariants={downloads}
        initialProvider={downloadProvider}
      />
    </>
  );
}
