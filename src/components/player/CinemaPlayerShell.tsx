"use client";

import React, { useRef } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ChevronRight,
  Download,
  Expand,
  Gauge,
  Keyboard,
  ListVideo,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Settings,
  Shrink,
  Subtitles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonVariants } from "@/components/ui/Button";
import { PlayerHelpModal } from "@/components/player/PlayerHelpModal";
import { PlayerSeriesDrawer } from "@/components/player/PlayerSeriesDrawer";
import { PlayerSeekBar } from "@/components/player/PlayerSeekBar";
import {
  QualityMenuPanel,
  SpeedMenuPanel,
  SubtitlesMenuPanel,
} from "@/components/player/PlayerControlMenus";
import { DownloadManagerModal } from "@/components/downloads/DownloadManagerModal";
import {
  formatClock,
  formatDurationClock,
} from "@/lib/playback/player-utils";
import { useCinemaPlayer } from "@/lib/playback/useCinemaPlayer";
import type { SubtitleFontSize } from "@/lib/playback/progress-store";
import { cn } from "@/lib/utils";
import type { MediaResolutionBundle, TitleDetails } from "@/types/media";

export interface CinemaPlayerShellProps {
  details: TitleDetails;
  initialBundle: MediaResolutionBundle | null;
  initialFallbackUsed?: boolean;
  season: number;
  episode: number;
  initialQualityParam?: number | null;
  initialResolveError?: string | null;
}

const SUB_FONT_CLASS: Record<SubtitleFontSize, string> = {
  sm: "text-xs sm:text-sm",
  md: "text-sm sm:text-base lg:text-lg",
  lg: "text-base sm:text-xl lg:text-2xl",
};

export function CinemaPlayerShell(props: CinemaPlayerShellProps) {
  const { details, season, episode } = props;
  const player = useCinemaPlayer(props);

  const lastTapRef = useRef<{ time: number; zone: "left" | "center" | "right" }>({
    time: 0,
    zone: "center",
  });

  const streams = player.bundle?.streams ?? [];
  const captions = player.bundle?.captions ?? [];
  const alternateH264 = streams.find(
    (s) =>
      s.id !== player.selectedVariant?.id &&
      (!s.codec || s.codec.toLowerCase() !== "hevc")
  );

  const hasErrorState = Boolean(
    player.resolveError ||
      player.playbackError ||
      (!player.resolving && !player.selectedVariant)
  );

  const isBlockingCenterOverlay =
    hasErrorState ||
    player.isEnded ||
    (player.resumePromptSec !== null && !player.isPlaying);

  const showSpinner =
    !hasErrorState &&
    (player.resolving ||
      Boolean(player.switchingStatus) ||
      player.isBuffering ||
      player.isInitialLoading);

  const showCenterPlayControl =
    player.controlsVisible && !isBlockingCenterOverlay;

  const isActiveCenterSpinner =
    showSpinner &&
    (player.resolving || Boolean(player.switchingStatus) || player.isPlaying);

  const handleSurfacePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isBlockingCenterOverlay) return;
    if (player.activeMenu !== "none") {
      player.setActiveMenu("none");
      return;
    }
    if (player.episodesOverlayOpen) {
      player.setEpisodesOverlayOpen(false);
      return;
    }

    if (e.pointerType === "touch") {
      const rect = e.currentTarget.getBoundingClientRect();
      const relX = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
      const zone: "left" | "center" | "right" =
        relX < 0.32 ? "left" : relX > 0.68 ? "right" : "center";

      const now = Date.now();
      if (
        zone !== "center" &&
        lastTapRef.current.zone === zone &&
        now - lastTapRef.current.time < 280
      ) {
        lastTapRef.current = { time: 0, zone: "center" };
        player.seekBy(zone === "left" ? -10 : 10);
        return;
      }

      lastTapRef.current = { time: now, zone };
      if (player.controlsVisible && player.isPlaying) {
        player.setControlsVisible(false);
      } else {
        player.scheduleAutoHide();
      }
      return;
    }

    // Mouse / pen click on empty stage toggles playback
    player.togglePlay();
  };

  const handleSurfaceDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isBlockingCenterOverlay) return;
    if ((e.target as HTMLElement).closest("button, a, input, [role='menu']")) {
      return;
    }
    void player.toggleFullscreen();
  };

  const formattedEpisodeTag = player.isSeries
    ? `S${season} · E${episode}`
    : null;

  return (
    <div className="mx-auto w-full max-w-[1440px] pb-8 sm:px-6 sm:pt-4 lg:px-8">
      {/* Immersive / Normal Video Cinema Stage */}
      <div
        ref={player.containerRef}
        onMouseMove={player.scheduleAutoHide}
        onDoubleClick={handleSurfaceDoubleClick}
        style={
          player.isImmersive
            ? undefined
            : {
                aspectRatio: player.aspectMetrics.aspectStyle,
                maxWidth: player.aspectMetrics.isPortrait
                  ? undefined
                  : `calc(78dvh * ${player.aspectMetrics.ratio.toFixed(4)})`,
              }
        }
        className={cn(
          "group/player relative w-full overflow-hidden bg-black select-none",
          player.isImmersive
            ? "fixed inset-0 z-[100] h-[100dvh] w-[100vw] max-h-none max-w-none rounded-none"
            : cn(
                "mx-auto block sm:rounded-xl sm:ring-1 sm:ring-white/10 sm:shadow-2xl",
                player.aspectMetrics.isPortrait
                  ? "max-h-[74dvh] max-w-full"
                  : "max-h-[78dvh]"
              ),
          player.isImmersive &&
            !player.controlsVisible &&
            player.isPlaying &&
            "cursor-none"
        )}
      >
        {/* Native Responsive Video Surface (always stretches to container coordinate box, preserving true media aspect via object-contain) */}
        <video
          ref={player.videoElRef}
          poster={details.backdropUrl || details.posterUrl}
          playsInline
          preload="metadata"
          crossOrigin="anonymous"
          className={cn(
            "absolute inset-0 block h-full w-full bg-black",
            player.fitMode === "cover" ? "object-cover" : "object-contain"
          )}
        />

        {/* Interactive Backdrop Hit-Layer (Touch Tap + Desktop Click) */}
        <div
          aria-hidden="true"
          onPointerUp={handleSurfacePointerUp}
          className="absolute inset-0 z-10"
        />

        {/* Top Scrim Overlay */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={cn(
            "pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-3 bg-gradient-to-b from-black/85 via-black/45 to-transparent px-3 pt-3 pb-10 transition-opacity duration-200 sm:px-5 sm:pt-4",
            player.isImmersive &&
              "pt-[max(0.75rem,env(safe-area-inset-top))] px-[max(1rem,env(safe-area-inset-left))]",
            player.controlsVisible
              ? "opacity-100"
              : "opacity-0"
          )}
        >
          <div className="pointer-events-auto flex min-w-0 items-center gap-2.5 sm:gap-3">
            {player.isImmersive ? (
              <button
                type="button"
                aria-label="Back from fullscreen"
                onClick={() => void player.exitImmersive()}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-black/55 text-warm-white ring-1 ring-white/15 backdrop-blur-sm transition-colors hover:bg-white/20 cursor-pointer"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
            ) : (
              <Link
                href={player.detailHref}
                aria-label="Back to title details"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-black/55 text-warm-white ring-1 ring-white/15 backdrop-blur-sm transition-colors hover:bg-white/20 sm:h-10 sm:w-auto sm:gap-1.5 sm:px-3"
              >
                <ArrowLeft className="h-4 w-4" />
                <span className="hidden text-xs font-medium sm:inline">Details</span>
              </Link>
            )}

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="truncate text-sm font-semibold text-warm-white drop-shadow sm:text-base">
                  {details.title}
                </p>
                {player.selectedVariant && (
                  <span className="hidden shrink-0 rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-warm-white/90 uppercase backdrop-blur-sm sm:inline-block">
                    {player.selectedVariant.label}
                  </span>
                )}
              </div>
              {formattedEpisodeTag && (
                <p className="flex items-center gap-2 text-[11px] font-medium text-warm-white/75 sm:text-xs">
                  <span>
                    {formattedEpisodeTag}
                    {player.fallbackUsed ? " · Fallback Source" : ""}
                  </span>
                  {showSpinner && !isActiveCenterSpinner && showCenterPlayControl && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-warm-white/80">
                      <Loader2 className="h-3 w-3 animate-spin text-cinema-red" />
                      Loading
                    </span>
                  )}
                </p>
              )}
              {!formattedEpisodeTag &&
                showSpinner &&
                !isActiveCenterSpinner &&
                showCenterPlayControl && (
                  <p className="inline-flex items-center gap-1 text-[10px] font-medium text-warm-white/80">
                    <Loader2 className="h-3 w-3 animate-spin text-cinema-red" />
                    Loading
                  </p>
                )}
            </div>
          </div>

          <div className="pointer-events-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
            {player.isImmersive &&
              player.isSeries &&
              details.seasons.length > 0 && (
                <button
                  type="button"
                  aria-label="Episodes list"
                  onClick={() =>
                    player.setEpisodesOverlayOpen((open) => !open)
                  }
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-black/55 px-3 text-xs font-medium text-warm-white ring-1 ring-white/15 backdrop-blur-sm hover:bg-white/20 cursor-pointer"
                >
                  <ListVideo className="h-4 w-4" />
                  <span className="hidden sm:inline">Episodes</span>
                </button>
              )}

            {player.isImmersive && (
              <button
                type="button"
                aria-label={
                  player.fitMode === "contain"
                    ? "Fill screen (crop edges)"
                    : "Fit entire picture"
                }
                title={player.fitMode === "contain" ? "Fill Screen" : "Fit Picture"}
                onClick={() =>
                  player.setFitMode((m) => (m === "contain" ? "cover" : "contain"))
                }
                className="inline-flex h-9 items-center gap-1 rounded-full bg-black/55 px-2.5 text-xs font-medium text-warm-white ring-1 ring-white/15 backdrop-blur-sm hover:bg-white/20 cursor-pointer"
              >
                {player.fitMode === "contain" ? (
                  <Expand className="h-3.5 w-3.5" />
                ) : (
                  <Shrink className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline">
                  {player.fitMode === "contain" ? "Fit" : "Fill"}
                </span>
              </button>
            )}

            <button
              type="button"
              aria-label="Open keyboard shortcuts help"
              onClick={() => player.setHelpOpen(true)}
              className="hidden h-9 w-9 items-center justify-center rounded-full bg-black/55 text-warm-white ring-1 ring-white/15 backdrop-blur-sm hover:bg-white/20 sm:inline-flex cursor-pointer"
            >
              <Keyboard className="h-4 w-4" />
            </button>

            <button
              type="button"
              aria-label="Open downloads"
              onClick={() => player.setDownloadOpen(true)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-gold ring-1 ring-white/15 backdrop-blur-sm hover:bg-white/20 cursor-pointer"
            >
              <Download className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Center Cinema Controls (-10s / Play-Pause / +10s) */}
        {showCenterPlayControl && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center gap-6 sm:gap-12"
          >
            <button
              type="button"
              aria-label="Seek backward 10 seconds"
              onClick={() => player.seekBy(-10)}
              className="pointer-events-auto flex h-12 w-12 flex-col items-center justify-center rounded-full bg-black/55 text-warm-white ring-1 ring-white/15 backdrop-blur-sm transition-transform hover:scale-105 hover:bg-black/80 active:scale-95 sm:h-14 sm:w-14 cursor-pointer"
            >
              <RotateCcw className="h-4 w-4 sm:h-5 sm:w-5" />
              <span className="mt-0.5 text-[9px] font-bold leading-none tabular-nums">
                10
              </span>
            </button>

            {isActiveCenterSpinner ? (
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-black/75 ring-1 ring-white/20 backdrop-blur-md sm:h-16 sm:w-16">
                <Loader2 className="h-7 w-7 animate-spin text-cinema-red" />
              </div>
            ) : (
              <button
                type="button"
                aria-label={player.isPlaying ? "Pause" : "Play"}
                onClick={player.togglePlay}
                className="pointer-events-auto inline-flex h-14 w-14 items-center justify-center rounded-full bg-cinema-red/90 text-warm-white shadow-[0_0_28px_rgba(201,29,46,0.55)] ring-2 ring-white/25 backdrop-blur-sm transition-transform hover:scale-105 hover:bg-cinema-red active:scale-95 sm:h-16 sm:w-16 cursor-pointer"
              >
                {player.isPlaying ? (
                  <Pause className="h-6 w-6 fill-current sm:h-7 sm:w-7" />
                ) : (
                  <Play className="ml-0.5 h-6 w-6 fill-current sm:h-7 sm:w-7" />
                )}
              </button>
            )}

            <button
              type="button"
              aria-label="Seek forward 10 seconds"
              onClick={() => player.seekBy(10)}
              className="pointer-events-auto flex h-12 w-12 flex-col items-center justify-center rounded-full bg-black/55 text-warm-white ring-1 ring-white/15 backdrop-blur-sm transition-transform hover:scale-105 hover:bg-black/80 active:scale-95 sm:h-14 sm:w-14 cursor-pointer"
            >
              <RotateCw className="h-4 w-4 sm:h-5 sm:w-5" />
              <span className="mt-0.5 text-[9px] font-bold leading-none tabular-nums">
                10
              </span>
            </button>
          </div>
        )}

        {/* Double-Tap / Keyboard Seek Feedback Pill */}
        {player.seekFeedback && (
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute top-1/2 z-20 -translate-y-1/2 rounded-full bg-black/75 px-3.5 py-1.5 text-xs font-semibold text-warm-white backdrop-blur-md",
              player.seekFeedback.dir === "back" ? "left-6" : "right-6"
            )}
          >
            {player.seekFeedback.dir === "back"
              ? `« ${player.seekFeedback.amount}s`
              : `${player.seekFeedback.amount}s »`}
          </div>
        )}

        {/* Active Loading / Switching Source / Buffering Indicator (shown when active center spinner or controls hidden) */}
        {showSpinner && (isActiveCenterSpinner || !showCenterPlayControl) && (
          <div
            className={cn(
              "pointer-events-none absolute inset-x-0 z-20 flex justify-center",
              isActiveCenterSpinner
                ? "bottom-20 sm:bottom-28"
                : "inset-y-0 items-center"
            )}
          >
            <div className="inline-flex items-center gap-2 rounded-full bg-black/75 px-3.5 py-1.5 text-xs font-medium text-warm-white ring-1 ring-white/15 backdrop-blur-md">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-cinema-red" />
              <span>
                {player.switchingStatus
                  ? player.switchingStatus
                  : player.resolving
                    ? "Resolving stream..."
                    : player.isBuffering
                      ? "Buffering..."
                      : "Loading..."}
              </span>
            </div>
          </div>
        )}

        {/* Subtitle Overlay (adapts vertical clearance dynamically with controls bar) */}
        {player.selectedTrack && player.activeSubtitleText && (
          <div
            aria-live="off"
            className={cn(
              "pointer-events-none absolute inset-x-4 z-20 flex justify-center text-center transition-[bottom] duration-200",
              player.controlsVisible
                ? "bottom-24 sm:bottom-28"
                : "bottom-4 sm:bottom-8"
            )}
          >
            <span
              style={{
                backgroundColor: `rgba(11, 11, 13, ${player.prefs.subtitleBgOpacity})`,
              }}
              className={cn(
                "max-w-[90ch] whitespace-pre-line rounded-md px-3 py-1 font-medium leading-snug text-warm-white shadow-lg",
                SUB_FONT_CLASS[player.prefs.subtitleFontSize]
              )}
            >
              {player.activeSubtitleText}
            </span>
          </div>
        )}

        {/* Resume vs Start Over Prompt */}
        {player.resumePromptSec !== null &&
          !player.isPlaying &&
          !hasErrorState && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute inset-0 z-30 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
            >
              <div className="w-full max-w-sm space-y-4 rounded-2xl border border-white/15 bg-charcoal/95 p-5 text-center shadow-2xl sm:p-6">
                <p className="text-[11px] font-semibold tracking-wider text-gold uppercase">
                  Continue Watching
                </p>
                <h2 className="text-lg font-bold text-warm-white">
                  Resume at {formatClock(player.resumePromptSec)}?
                </h2>
                <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
                  <Button variant="primary" onClick={player.resumePlayback}>
                    <Play className="h-4 w-4 fill-current" />
                    Resume
                  </Button>
                  <Button variant="secondary" onClick={player.startOverPlayback}>
                    Start Over
                  </Button>
                </div>
              </div>
            </div>
          )}

        {/* Playback Completed Overlay */}
        {player.isEnded && !hasErrorState && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-0 z-30 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          >
            <div className="w-full max-w-md space-y-4 rounded-2xl border border-white/15 bg-charcoal/95 p-5 text-center shadow-2xl sm:p-6">
              <p className="text-[11px] font-semibold tracking-wider text-success uppercase">
                Playback Completed
              </p>
              {player.isSeries && player.adjacent.next ? (
                <>
                  <h2 className="text-lg font-bold text-warm-white sm:text-xl">
                    Up Next: Season {player.adjacent.next.season} · Episode{" "}
                    {player.adjacent.next.episode}
                  </h2>
                  {player.autoplayCountdown !== null && (
                    <p className="text-sm text-gold">
                      Starting in {player.autoplayCountdown}s...
                    </p>
                  )}
                  <div className="flex flex-wrap justify-center gap-2.5">
                    <Link
                      href={player.makeWatchUrl(
                        player.adjacent.next.season,
                        player.adjacent.next.episode
                      )}
                      className={buttonVariants({ variant: "primary" })}
                    >
                      Play Next Episode
                      <ChevronRight className="h-4 w-4" />
                    </Link>
                    {player.autoplayCountdown !== null && (
                      <Button
                        variant="secondary"
                        onClick={() => player.setAutoplayCountdown(null)}
                      >
                        Cancel Autoplay
                      </Button>
                    )}
                    <Button variant="outline" onClick={player.replayVideo}>
                      Replay
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <h2 className="text-lg font-bold text-warm-white sm:text-xl">
                    Finished {details.title}
                  </h2>
                  <div className="flex flex-wrap justify-center gap-2.5">
                    <Button variant="primary" onClick={player.replayVideo}>
                      <RotateCcw className="h-4 w-4" />
                      Replay
                    </Button>
                    <Link
                      href={player.detailHref}
                      className={buttonVariants({ variant: "secondary" })}
                    >
                      Back to Details
                    </Link>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* Source / Playback Error Overlay */}
        {hasErrorState && (
          <div
            role="alert"
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-0 z-30 flex items-center justify-center bg-black/90 p-4 backdrop-blur-md"
          >
            <div className="w-full max-w-md space-y-3.5 rounded-2xl border border-error/40 bg-charcoal p-5 text-center shadow-2xl sm:p-6">
              <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-error/15 text-error">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <h2 className="text-base font-bold text-warm-white sm:text-lg">
                Playback Unavailable
              </h2>
              <p className="text-xs text-muted sm:text-sm">
                {player.playbackError ||
                  player.resolveError ||
                  "No playable stream variants were found for this item."}
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => void player.reResolveMedia(false)}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retry
                </Button>
                {alternateH264 && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => player.switchQuality(alternateH264)}
                  >
                    Switch to {alternateH264.label}
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void player.reResolveMedia(true)}
                >
                  Try Fallback Provider
                </Button>
                <Link
                  href={player.detailHref}
                  className={buttonVariants({ variant: "ghost", size: "sm" })}
                >
                  Back to Details
                </Link>
              </div>
            </div>
          </div>
        )}

        {/* In-Fullscreen Slide-Over Episode Drawer */}
        {player.isImmersive &&
          player.episodesOverlayOpen &&
          player.isSeries &&
          details.seasons.length > 0 && (
            <div
              onClick={() => player.setEpisodesOverlayOpen(false)}
              className="absolute inset-0 z-40 flex justify-end bg-black/60 backdrop-blur-xs"
            >
              <div className="h-full w-full max-w-sm border-l border-white/10 shadow-2xl">
                <PlayerSeriesDrawer
                  variant="overlay"
                  provider={details.provider}
                  subjectId={details.subjectId}
                  detailPath={player.detailPath}
                  seasons={details.seasons}
                  currentSeason={season}
                  currentEpisode={episode}
                  autoplayNext={player.prefs.autoplayNext}
                  onToggleAutoplayNext={player.updateAutoplayNext}
                  onCloseOverlay={() => player.setEpisodesOverlayOpen(false)}
                />
              </div>
            </div>
          )}

        {/* Bottom Scrim & Control Bar */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={cn(
            "absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/75 to-transparent px-3 pb-2.5 pt-10 transition-opacity duration-200 sm:px-5 sm:pb-4",
            player.isImmersive &&
              "pb-[max(0.75rem,env(safe-area-inset-bottom))] px-[max(1rem,env(safe-area-inset-left))]",
            player.controlsVisible
              ? "opacity-100"
              : "pointer-events-none opacity-0"
          )}
        >
          {/* Full-Width Seek Bar */}
          <PlayerSeekBar
            currentTime={player.currentTime}
            duration={player.duration}
            bufferedTime={player.bufferedTime}
            disabled={!player.selectedVariant}
            onSeek={player.seekTo}
            onScrubStateChange={(scrubbing) => {
              if (scrubbing) player.scheduleAutoHide();
            }}
          />

          {/* Compact Single-Row Action Strip */}
          <div className="mt-0.5 flex items-center justify-between gap-2">
            {/* Left Group: Volume & Timestamps */}
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label={
                    player.muted || player.volume === 0 ? "Unmute" : "Mute"
                  }
                  onClick={player.toggleMute}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-warm-white hover:bg-white/10 cursor-pointer"
                >
                  {player.muted || player.volume === 0 ? (
                    <VolumeX className="h-4 w-4 text-error" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={player.muted ? 0 : player.volume}
                  aria-label="Volume"
                  onChange={(e) => player.setVolumeLevel(Number(e.target.value))}
                  className="hidden w-16 accent-cinema-red sm:block cursor-pointer"
                />
              </div>

              <span className="inline-flex items-center gap-1 truncate text-xs font-medium text-warm-white/90 tabular-nums">
                <span>{formatClock(player.currentTime)}</span>
                <span className="text-warm-white/50">/</span>
                <span>{formatDurationClock(player.duration)}</span>
              </span>
            </div>

            {/* Right Group: CC / Speed / Quality / PiP / Fullscreen */}
            <div className="relative flex shrink-0 items-center gap-0.5 sm:gap-1.5">
              {player.subError && (
                <span className="hidden rounded-full bg-warning/20 px-2 py-0.5 text-[11px] text-gold lg:inline">
                  {player.subError}
                </span>
              )}

              {/* Subtitles Button + Menu */}
              <div className="relative">
                <button
                  type="button"
                  aria-label="Subtitles menu"
                  aria-expanded={player.activeMenu === "subtitles"}
                  onClick={() =>
                    player.setActiveMenu((m) =>
                      m === "subtitles" ? "none" : "subtitles"
                    )
                  }
                  className={cn(
                    "inline-flex h-9 items-center gap-1 rounded-full px-2.5 text-xs font-medium transition-colors cursor-pointer",
                    player.selectedTrack
                      ? "bg-cinema-red/30 text-warm-white ring-1 ring-cinema-red"
                      : "text-warm-white/85 hover:bg-white/10"
                  )}
                >
                  <Subtitles className="h-4 w-4" />
                  <span className="hidden md:inline">
                    {player.subLoading
                      ? "Loading..."
                      : player.selectedTrack
                        ? player.selectedTrack.languageLabel
                        : "CC"}
                  </span>
                </button>

                {player.activeMenu === "subtitles" && (
                  <SubtitlesMenuPanel
                    captions={captions}
                    selectedTrack={player.selectedTrack}
                    subError={player.subError}
                    fontSize={player.prefs.subtitleFontSize}
                    bgOpacity={player.prefs.subtitleBgOpacity}
                    offsetMs={player.subOffsetMs}
                    isImmersive={player.isImmersive}
                    onSelectTrack={player.selectSubtitleTrack}
                    onUpdateStyle={player.updateSubtitleStyle}
                    onChangeOffsetMs={player.setSubOffsetMs}
                  />
                )}
              </div>

              {/* Speed Button + Menu */}
              <div className="relative">
                <button
                  type="button"
                  aria-label="Playback speed"
                  aria-expanded={player.activeMenu === "speed"}
                  onClick={() =>
                    player.setActiveMenu((m) =>
                      m === "speed" ? "none" : "speed"
                    )
                  }
                  className="inline-flex h-9 items-center gap-1 rounded-full px-2 text-xs font-medium text-warm-white/90 hover:bg-white/10 cursor-pointer"
                >
                  <Gauge className="h-3.5 w-3.5 hidden sm:inline" />
                  <span className="tabular-nums">{player.playbackSpeed}x</span>
                </button>

                {player.activeMenu === "speed" && (
                  <SpeedMenuPanel
                    playbackSpeed={player.playbackSpeed}
                    isImmersive={player.isImmersive}
                    onSelectSpeed={player.setSpeed}
                  />
                )}
              </div>

              {/* Quality Button + Menu */}
              <div className="relative">
                <button
                  type="button"
                  aria-label="Quality menu"
                  aria-expanded={player.activeMenu === "quality"}
                  onClick={() =>
                    player.setActiveMenu((m) =>
                      m === "quality" ? "none" : "quality"
                    )
                  }
                  className="inline-flex h-9 items-center gap-1 rounded-full px-2 text-xs font-medium text-warm-white/90 hover:bg-white/10 cursor-pointer"
                >
                  <Settings className="h-3.5 w-3.5 hidden sm:inline" />
                  <span>{player.selectedVariant?.label || "Quality"}</span>
                </button>

                {player.activeMenu === "quality" && (
                  <QualityMenuPanel
                    streams={streams}
                    selectedVariant={player.selectedVariant}
                    isImmersive={player.isImmersive}
                    onSelectVariant={player.switchQuality}
                  />
                )}
              </div>

              {player.pipSupported && (
                <button
                  type="button"
                  aria-label="Picture in Picture"
                  onClick={() => void player.togglePiP()}
                  className="hidden h-9 w-9 items-center justify-center rounded-full text-warm-white hover:bg-white/10 sm:inline-flex cursor-pointer"
                >
                  <PictureInPicture2 className="h-4 w-4" />
                </button>
              )}

              <button
                type="button"
                aria-label={
                  player.isImmersive ? "Exit fullscreen" : "Enter fullscreen"
                }
                onClick={() => void player.toggleFullscreen()}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-warm-white hover:bg-white/10 cursor-pointer"
              >
                {player.isImmersive ? (
                  <Minimize className="h-4 w-4" />
                ) : (
                  <Maximize className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Keep Modals Accessible Inside Fullscreen Container When Active */}
        <div
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <PlayerHelpModal
            open={player.helpOpen}
            onClose={() => player.setHelpOpen(false)}
          />
          <DownloadManagerModal
            open={player.downloadOpen}
            onClose={() => player.setDownloadOpen(false)}
            item={details}
            season={season}
            episode={episode}
            initialVariants={player.bundle?.downloads}
          />
        </div>
      </div>

      {/* Compact Title Strip Below Player (Normal Viewing Mode) */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-4 sm:px-0">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-base font-bold text-warm-white sm:text-xl">
              {details.title}
              {player.isSeries ? ` · S${season} E${episode}` : ""}
            </h1>
            {player.fallbackUsed && <Badge variant="gold">Fallback Active</Badge>}
          </div>
          <p className="text-xs text-muted">
            Source: {player.bundle?.provider || details.provider}
            {player.selectedVariant ? ` · ${player.selectedVariant.label}` : ""}
            {player.videoDimensions
              ? ` · ${player.videoDimensions.width}×${player.videoDimensions.height}`
              : ""}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {player.isSeries && player.adjacent.next && (
            <Link
              href={player.makeWatchUrl(
                player.adjacent.next.season,
                player.adjacent.next.episode
              )}
              className={buttonVariants({
                variant: "primary",
                size: "sm",
                className: "hidden sm:inline-flex",
              })}
            >
              Next Episode
              <ChevronRight className="h-4 w-4" />
            </Link>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => player.setHelpOpen(true)}
            aria-label="Keyboard shortcuts"
            className="sm:hidden"
          >
            <Keyboard className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Streamlined Episode Browser Below Player */}
      {player.isSeries && details.seasons.length > 0 && (
        <div className="mt-4 px-3 sm:px-0">
          <PlayerSeriesDrawer
            provider={details.provider}
            subjectId={details.subjectId}
            detailPath={player.detailPath}
            seasons={details.seasons}
            currentSeason={season}
            currentEpisode={episode}
            autoplayNext={player.prefs.autoplayNext}
            onToggleAutoplayNext={player.updateAutoplayNext}
          />
        </div>
      )}
    </div>
  );
}
