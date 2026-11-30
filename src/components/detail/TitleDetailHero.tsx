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
  Globe,
  Play,
  Share2,
  Star,
  Subtitles,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonVariants } from "@/components/ui/Button";
import { DownloadManagerModal } from "@/components/downloads/DownloadManagerModal";
import { BackButton } from "@/components/navigation/BackButton";
import { useGuestLibrary } from "@/components/providers/GuestLibraryProvider";
import { useToast } from "@/components/ui/ToastProvider";
import {
  GUEST_PROGRESS_KEY,
  type GuestProgressEntry,
} from "@/components/home/PersonalHomeRails";
import { formatRuntimeFromSeconds } from "@/lib/utils";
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
  const { toast } = useToast();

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

  const canWatch = details.hasResource && playable && !details.isForbidden;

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

  const handleShare = async () => {
    const shareUrl = window.location.href;
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast({ title: "Link copied", description: details.title, tone: "success" });
    } catch {
      toast({ title: "Copy link from address bar", tone: "info" });
    }
  };

  return (
    <>
      <section className="relative overflow-hidden rounded-2xl border border-border bg-charcoal">
        {/* Atmospheric Backdrop */}
        {backdrop && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={backdrop}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full object-cover object-center opacity-35"
          />
        )}
        <div
          aria-hidden="true"
          className="cv-hero-scrim absolute inset-0"
        />

        <div className="relative z-10 p-5 sm:p-8 md:p-10">
          {/* Back & Breadcrumb Navigation */}
          <div className="mb-6 flex flex-wrap items-center gap-3">
            <BackButton fallbackHref="/discover" label="Back" />
            <nav
              aria-label="Breadcrumb"
              className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-muted"
            >
              <Link href="/" className="hover:text-warm-white">
                Home
              </Link>
              <span aria-hidden="true">/</span>
              <Link
                href={
                  details.mediaType === "series"
                    ? "/discover?type=series"
                    : "/discover?type=movie"
                }
                className="hover:text-warm-white"
              >
                {details.mediaType === "series" ? "TV Series" : "Movies"}
              </Link>
              <span aria-hidden="true">/</span>
              <span className="truncate text-warm-white/90">{details.title}</span>
            </nav>
          </div>

          {/* Split Layout */}
          <div className="grid gap-8 md:grid-cols-[230px_minmax(0,1fr)] lg:grid-cols-[260px_minmax(0,1fr)]">
            {/* Poster */}
            <div className="mx-auto w-48 sm:w-56 md:mx-0 md:w-full">
              <div className="aspect-[2/3] overflow-hidden rounded-xl border border-warm-white/15 bg-midnight shadow-2xl">
                {!details.posterUrl || posterErr ? (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center">
                    <Film className="h-9 w-9 text-cinema-red" />
                    <span className="text-xs text-muted">{details.title}</span>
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
            </div>

            {/* Metadata & Actions */}
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="red">
                  {details.mediaType === "series" ? "Series" : "Movie"}
                </Badge>
                {details.year && <Badge variant="outline">{details.year}</Badge>}
                {typeof details.rating === "number" && details.rating > 0 && (
                  <Badge variant="gold">
                    <Star className="h-3 w-3 fill-gold text-gold" />
                    {details.rating.toFixed(1)}
                    {details.ratingCount
                      ? ` (${details.ratingCount.toLocaleString()})`
                      : ""}
                  </Badge>
                )}
                {runtime && (
                  <span className="inline-flex items-center gap-1 text-xs text-warm-white/80">
                    <Clock className="h-3.5 w-3.5 text-muted" />
                    {runtime}
                  </span>
                )}
                {details.country && (
                  <span className="inline-flex items-center gap-1 text-xs text-warm-white/80">
                    <Globe className="h-3.5 w-3.5 text-muted" />
                    {details.country}
                  </span>
                )}
              </div>

              <h1 className="text-3xl font-bold leading-tight text-warm-white sm:text-4xl lg:text-5xl">
                {details.title}
              </h1>

              {details.genres.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {details.genres.map((genre) => (
                    <Link
                      key={genre}
                      href={`/discover?genre=${encodeURIComponent(genre)}`}
                      className="rounded-full border border-border-strong bg-midnight/70 px-3.5 py-1 text-xs font-medium text-warm-white/85 transition-colors hover:border-cinema-red/70"
                    >
                      {genre}
                    </Link>
                  ))}
                </div>
              )}

              <p className="max-w-3xl text-sm leading-relaxed text-warm-white/80 md:text-base">
                {details.overview ||
                  "Synopsis is not provided by the upstream catalog for this title."}
              </p>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                {canWatch ? (
                  <Link
                    href={watchHref}
                    className={buttonVariants({ variant: "primary", size: "lg" })}
                  >
                    <Play className="h-4 w-4 fill-current" />
                    {watchLabel}
                  </Link>
                ) : (
                  <Button variant="secondary" size="lg" disabled>
                    <AlertCircle className="h-4 w-4 text-warning" />
                    {watchLabel}
                  </Button>
                )}

                <Button
                  variant={saved ? "outline" : "secondary"}
                  size="lg"
                  aria-pressed={saved}
                  onClick={() => toggleWatchlist(details)}
                >
                  <Bookmark
                    className={
                      saved
                        ? "h-4 w-4 fill-cinema-red text-cinema-red"
                        : "h-4 w-4"
                    }
                  />
                  {saved ? "In Watchlist" : "Add to Watchlist"}
                </Button>

                <Button
                  variant={watched ? "outline" : "ghost"}
                  size="lg"
                  aria-pressed={watched}
                  onClick={() => toggleWatched(details)}
                >
                  <Check className={watched ? "h-4 w-4 text-success" : "h-4 w-4"} />
                  {watched ? "Watched" : "Mark Watched"}
                </Button>

                {details.trailerUrl && (
                  <Button
                    variant="outline"
                    size="lg"
                    onClick={() => setTrailerOpen(true)}
                  >
                    <Film className="h-4 w-4 text-gold" />
                    Watch Trailer
                  </Button>
                )}

                {downloads && downloads.length > 0 && (
                  <Button
                    variant="outline"
                    size="lg"
                    onClick={() => setDownloadOpen(true)}
                  >
                    <Download className="h-4 w-4 text-gold" />
                    Download
                  </Button>
                )}

                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Share title link"
                  onClick={() => void handleShare()}
                >
                  <Share2 className="h-4 w-4" />
                </Button>
              </div>

              {!canWatch && (
                <p className="text-xs text-warning">
                  No authorized stream source is currently exposed for this title. Metadata and recommendations remain available below.
                </p>
              )}

              {/* Subtitle Languages Summary */}
              {details.subtitleLanguages &&
                details.subtitleLanguages.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 border-t border-warm-white/10 pt-4 text-xs text-muted">
                    <span className="inline-flex items-center gap-1.5 font-medium text-warm-white/90 mr-1">
                      <Subtitles className="h-3.5 w-3.5 text-cinema-red" />
                      Subtitles:
                    </span>
                    {details.subtitleLanguages.slice(0, 8).map((lang) => (
                      <span
                        key={lang}
                        className="rounded-md bg-midnight/75 px-2 py-0.5 text-[11px] text-muted"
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
          </div>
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
