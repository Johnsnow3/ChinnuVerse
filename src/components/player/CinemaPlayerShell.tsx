"use client";

import React, { useCallback, useRef, useState } from "react";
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
import { BackButton } from "@/components/navigation/BackButton";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonVariants } from "@/components/ui/Button";
import { PlayerHelpModal } from "@/components/player/PlayerHelpModal";
import { PlayerSeriesDrawer } from "@/components/player/PlayerSeriesDrawer";
import { PlayerSeekBar } from "@/components/player/PlayerSeekBar";
import {
  QualityMenuPanel,
  SpeedMenuPanel,
  SubtitlesMenuPanel,
  type MenuPlacement,
} from "@/components/player/PlayerControlMenus";
import { DownloadManagerModal } from "@/components/downloads/DownloadManagerModal";
import {
  formatClock,
  formatDurationClock,
} from "@/lib/playback/player-utils";
import {
  type ActivePlayerMenu,
  useCinemaPlayer,
} from "@/lib/playback/useCinemaPlayer";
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
  canViewDiagnostics?: boolean;
}

const SUB_FONT_CLASS: Record<SubtitleFontSize, string> = {
  sm: "text-xs sm:text-sm",
  md: "text-sm sm:text-base lg:text-lg",
  lg: "text-base sm:text-xl lg:text-2xl",
};

function stopInteractionBubble(e: React.SyntheticEvent) {
  e.stopPropagation();
}

export function CinemaPlayerShell(props: CinemaPlayerShellProps) {
  const {
    details,
    season,
    episode,
    canViewDiagnostics = process.env.NODE_ENV !== "production",
  } = props;
  const player = useCinemaPlayer(props);
  const [menuPlacement, setMenuPlacement] = useState<MenuPlacement>("above");
  const [diagOpen, setDiagOpen] = useState(false);

  const lastTapRef = useRef<{ time: number; zone: "left" | "center" | "right" }>({
    time: 0,
    zone: "center",
  });

  const streams = player.bundle?.streams ?? [];
  const captions = player.bundle?.captions ?? [];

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
    (player.resolving ||
      Boolean(player.switchingStatus) ||
      player.isPlaying ||
      player.isInitialLoading ||
      player.isBuffering);

  const toggleAnchoredMenu = useCallback(
    (
      menu: Exclude<ActivePlayerMenu, "none">,
      triggerEl: HTMLElement | null
    ) => {
      player.setActiveMenu((prev) => {
        if (prev === menu) return "none";

        if (player.isImmersive) {
          setMenuPlacement("above");
        } else if (triggerEl && typeof window !== "undefined") {
          const rect = triggerEl.getBoundingClientRect();
          const containerHeight =
            player.containerRef.current?.getBoundingClientRect().height ?? 0;
          const spaceAbove = rect.top;
          const spaceBelow = window.innerHeight - rect.bottom;
          if (containerHeight < 360 || (spaceBelow > spaceAbove && spaceAbove < 320)) {
            setMenuPlacement("below");
          } else {
            setMenuPlacement("above");
          }
        } else {
          setMenuPlacement("above");
        }

        return menu;
      });
    },
    [player]
  );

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
    <div className="mx-auto w-full max-w-[1440px] pb-3 sm:px-6 sm:pt-3 sm:pb-6 lg:px-8">
      {/* Dedicated Top Back & Context Strip (hidden inside immersive fullscreen) */}
      {!player.isImmersive && (
        <div className="flex items-center justify-between gap-3 px-3 py-2 sm:px-0 sm:pb-3 sm:pt-0">
          <div className="flex min-w-0 items-center gap-2.5">
            <BackButton fallbackHref={player.detailHref} label="Back" />
            <span className="truncate text-xs text-muted sm:text-sm">
              {details.title}
              {formattedEpisodeTag ? ` · ${formattedEpisodeTag}` : ""}
            </span>
          </div>
          <Link
            href={player.detailHref}
            className="hidden shrink-0 text-xs font-medium text-muted hover:text-warm-white sm:inline-flex"
          >
            Title Details
          </Link>
        </div>
      )}

      {/* Outer Player Root (overflow-visible in normal mode so anchored menus are never clipped) */}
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
          "group/player relative w-full bg-black select-none",
          player.isImmersive
            ? "fixed inset-0 z-[100] h-[100dvh] w-[100vw] max-h-none max-w-none overflow-hidden rounded-none"
            : cn(
                "mx-auto block overflow-visible sm:rounded-xl",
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
        {/* Clipped Inner Media Surface */}
        <div
          className={cn(
            "relative h-full w-full overflow-hidden bg-black",
            !player.isImmersive &&
              "sm:rounded-xl sm:ring-1 sm:ring-white/10 sm:shadow-2xl"
          )}
        >
          {/* Native Responsive Video Surface */}
          <video
            ref={player.videoElRef}
            poster={details.backdropUrl || details.posterUrl}
            playsInline
            preload="metadata"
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

          {/* Top Scrim Overlay (pointer-events-none outer wrapper prevents gradient blocking center buttons) */}
          <div
            className={cn(
              "pointer-events-none absolute inset-x-0 top-0 z-30 flex items-start justify-between gap-3 bg-gradient-to-b from-black/85 via-black/40 to-transparent px-3 pt-2 pb-4 transition-opacity duration-200 sm:px-5 sm:pt-4 sm:pb-8",
              player.isImmersive &&
                "pt-[max(0.75rem,env(safe-area-inset-top))] px-[max(1rem,env(safe-area-inset-left))]",
              player.controlsVisible ? "opacity-100" : "opacity-0"
            )}
          >
            <div
              onClick={stopInteractionBubble}
              onPointerUp={stopInteractionBubble}
              className="pointer-events-auto flex min-w-0 items-center gap-2.5 sm:gap-3"
            >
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
                  <span className="hidden text-xs font-medium sm:inline">
                    Details
                  </span>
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
                {(formattedEpisodeTag || showSpinner) && (
                  <p className="flex items-center gap-2 text-[11px] font-medium text-warm-white/75 sm:text-xs">
                    {formattedEpisodeTag && (
                      <span>
                        {formattedEpisodeTag}
                        {player.fallbackUsed ? " · Fallback Source" : ""}
                      </span>
                    )}
                    {showSpinner && (
                      <span className="inline-flex items-center gap-1 text-[10px] text-warm-white/90">
                        <Loader2 className="h-3 w-3 animate-spin text-cinema-red" />
                        {player.loadingStageLabel}
                      </span>
                    )}
                  </p>
                )}
              </div>
            </div>

            <div
              onClick={stopInteractionBubble}
              onPointerUp={stopInteractionBubble}
              className="pointer-events-auto flex shrink-0 items-center gap-1.5 sm:gap-2"
            >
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
                    player.setFitMode((m) =>
                      m === "contain" ? "cover" : "contain"
                    )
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
            <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center gap-5 sm:gap-12">
              <button
                type="button"
                aria-label="Seek backward 10 seconds"
                onPointerUp={stopInteractionBubble}
                onClick={(e) => {
                  e.stopPropagation();
                  player.seekBy(-10);
                }}
                className="pointer-events-auto flex h-11 w-11 flex-col items-center justify-center rounded-full bg-black/60 text-warm-white ring-1 ring-white/15 backdrop-blur-sm transition-transform hover:scale-105 hover:bg-black/80 active:scale-95 sm:h-14 sm:w-14 cursor-pointer"
              >
                <RotateCcw className="h-4 w-4 sm:h-5 sm:w-5" />
                <span className="mt-0.5 text-[9px] font-bold leading-none tabular-nums">
                  10
                </span>
              </button>

              {isActiveCenterSpinner ? (
                <div
                  aria-label={player.loadingStageLabel}
                  className="pointer-events-none flex h-12 w-12 items-center justify-center rounded-full bg-black/75 ring-1 ring-white/20 backdrop-blur-md sm:h-16 sm:w-16"
                >
                  <Loader2 className="h-6 w-6 animate-spin text-cinema-red sm:h-7 sm:w-7" />
                </div>
              ) : (
                <button
                  type="button"
                  aria-label={player.isPlaying ? "Pause" : "Play"}
                  onPointerUp={stopInteractionBubble}
                  onClick={(e) => {
                    e.stopPropagation();
                    player.togglePlay();
                  }}
                  className="pointer-events-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-cinema-red/90 text-warm-white shadow-[0_0_28px_rgba(201,29,46,0.55)] ring-2 ring-white/25 backdrop-blur-sm transition-transform hover:scale-105 hover:bg-cinema-red active:scale-95 sm:h-16 sm:w-16 cursor-pointer"
                >
                  {player.isPlaying ? (
                    <Pause className="h-5 w-5 fill-current sm:h-7 sm:w-7" />
                  ) : (
                    <Play className="ml-0.5 h-5 w-5 fill-current sm:h-7 sm:w-7" />
                  )}
                </button>
              )}

              <button
                type="button"
                aria-label="Seek forward 10 seconds"
                onPointerUp={stopInteractionBubble}
                onClick={(e) => {
                  e.stopPropagation();
                  player.seekBy(10);
                }}
                className="pointer-events-auto flex h-11 w-11 flex-col items-center justify-center rounded-full bg-black/60 text-warm-white ring-1 ring-white/15 backdrop-blur-sm transition-transform hover:scale-105 hover:bg-black/80 active:scale-95 sm:h-14 sm:w-14 cursor-pointer"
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
                "pointer-events-none absolute top-1/2 z-30 -translate-y-1/2 rounded-full bg-black/75 px-3.5 py-1.5 text-xs font-semibold text-warm-white backdrop-blur-md",
                player.seekFeedback.dir === "back" ? "left-6" : "right-6"
              )}
            >
              {player.seekFeedback.dir === "back"
                ? `« ${player.seekFeedback.amount}s`
                : `${player.seekFeedback.amount}s »`}
            </div>
          )}

          {/* Loading / Buffering Status Pill when controls auto-hidden */}
          {showSpinner && !showCenterPlayControl && (
            <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
              <div className="inline-flex items-center gap-2 rounded-full bg-black/75 px-3.5 py-1.5 text-xs font-medium text-warm-white ring-1 ring-white/15 backdrop-blur-md">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-cinema-red" />
                <span>{player.loadingStageLabel}</span>
              </div>
            </div>
          )}

          {/* Subtitle Overlay */}
          {player.selectedTrack && player.activeSubtitleText && (
            <div
              aria-live="off"
              className={cn(
                "pointer-events-none absolute inset-x-4 z-20 flex justify-center text-center transition-[bottom] duration-200",
                player.controlsVisible
                  ? "bottom-20 sm:bottom-24"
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

          {/* Resume vs Start Over Prompt (compact for narrow 16:9 mobile) */}
          {player.resumePromptSec !== null &&
            !player.isPlaying &&
            !hasErrorState && (
              <div
                onClick={stopInteractionBubble}
                onPointerUp={stopInteractionBubble}
                className="absolute inset-0 z-40 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-4"
              >
                <div className="w-full max-w-sm space-y-2.5 rounded-2xl border border-white/15 bg-charcoal/95 p-3.5 text-center shadow-2xl sm:space-y-4 sm:p-6">
                  <p className="text-[10px] font-semibold tracking-wider text-gold uppercase sm:text-[11px]">
                    Continue Watching
                  </p>
                  <h2 className="text-base font-bold text-warm-white sm:text-lg">
                    Resume at {formatClock(player.resumePromptSec)}?
                  </h2>
                  <div className="flex items-center justify-center gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={player.resumePlayback}
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      Resume
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={player.startOverPlayback}
                    >
                      Start Over
                    </Button>
                  </div>
                </div>
              </div>
            )}

          {/* Playback Completed Overlay */}
          {player.isEnded && !hasErrorState && (
            <div
              onClick={stopInteractionBubble}
              onPointerUp={stopInteractionBubble}
              className="absolute inset-0 z-40 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
            >
              <div className="w-full max-w-md space-y-3 rounded-2xl border border-white/15 bg-charcoal/95 p-4 text-center shadow-2xl sm:space-y-4 sm:p-6">
                <p className="text-[11px] font-semibold tracking-wider text-success uppercase">
                  Playback Completed
                </p>
                {player.isSeries && player.adjacent.next ? (
                  <>
                    <h2 className="text-base font-bold text-warm-white sm:text-xl">
                      Up Next: Season {player.adjacent.next.season} · Episode{" "}
                      {player.adjacent.next.episode}
                    </h2>
                    {player.autoplayCountdown !== null && (
                      <p className="text-sm text-gold">
                        Starting in {player.autoplayCountdown}s...
                      </p>
                    )}
                    <div className="flex flex-wrap justify-center gap-2">
                      <Link
                        href={player.makeWatchUrl(
                          player.adjacent.next.season,
                          player.adjacent.next.episode
                        )}
                        className={buttonVariants({
                          variant: "primary",
                          size: "sm",
                        })}
                      >
                        Play Next Episode
                        <ChevronRight className="h-4 w-4" />
                      </Link>
                      {player.autoplayCountdown !== null && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => player.setAutoplayCountdown(null)}
                        >
                          Cancel Autoplay
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={player.replayVideo}
                      >
                        Replay
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    <h2 className="text-base font-bold text-warm-white sm:text-xl">
                      Finished {details.title}
                    </h2>
                    <div className="flex flex-wrap justify-center gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={player.replayVideo}
                      >
                        <RotateCcw className="h-4 w-4" />
                        Replay
                      </Button>
                      <Link
                        href={player.detailHref}
                        className={buttonVariants({
                          variant: "secondary",
                          size: "sm",
                        })}
                      >
                        Back to Details
                      </Link>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Genuine Playback / Resolution Failure Overlay (never auto-switches quality) */}
          {hasErrorState && (
            <div
              role="alert"
              onClick={stopInteractionBubble}
              onPointerUp={stopInteractionBubble}
              className="absolute inset-0 z-40 flex items-center justify-center bg-black/90 p-3 backdrop-blur-md sm:p-4"
            >
              <div className="w-full max-w-md space-y-2.5 rounded-2xl border border-error/40 bg-charcoal p-4 text-center shadow-2xl sm:space-y-3.5 sm:p-6">
                <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-full bg-error/15 text-error sm:h-10 sm:w-10">
                  <AlertTriangle className="h-4 w-4 sm:h-5 sm:w-5" />
                </div>
                <h2 className="text-sm font-bold text-warm-white sm:text-lg">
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
                    onClick={() => void player.reResolveMedia(true)}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry
                  </Button>
                  {streams.length > 1 &&
                    streams
                      .filter((v) => v.id !== player.selectedVariant?.id)
                      .slice(0, 2)
                      .map((alt) => (
                        <Button
                          key={alt.id || alt.label}
                          variant="secondary"
                          size="sm"
                          onClick={() => player.switchQuality(alt)}
                        >
                          Try {alt.label}
                        </Button>
                      ))}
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
        </div>

        {/* Bottom Scrim & Control Bar (anchored cleanly outside inner overflow-hidden so popovers never get clipped or displaced to footer!) */}
        <div
          onClick={stopInteractionBubble}
          onPointerUp={stopInteractionBubble}
          className={cn(
            "pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/75 to-transparent px-3 pt-4 pb-2 transition-opacity duration-200 sm:px-5 sm:pt-8 sm:pb-4",
            !player.isImmersive && "sm:rounded-b-xl",
            player.isImmersive &&
              "pb-[max(0.75rem,env(safe-area-inset-bottom))] px-[max(1rem,env(safe-area-inset-left))]",
            player.activeMenu !== "none" ? "z-[55]" : "z-30",
            player.controlsVisible ? "opacity-100" : "opacity-0"
          )}
        >
          {/* Full-Width Seek Bar */}
          <div
            className={cn(
              player.controlsVisible ? "pointer-events-auto" : "pointer-events-none"
            )}
          >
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
          </div>

          {/* Single-Row Bottom Controls Bar */}
          <div
            className={cn(
              "mt-0.5 flex items-center justify-between gap-2",
              player.controlsVisible ? "pointer-events-auto" : "pointer-events-none"
            )}
          >
            {/* Left Group: Bottom Play/Pause + Volume + Time */}
            <div className="flex min-w-0 items-center gap-1 sm:gap-2">
              <button
                type="button"
                aria-label={player.isPlaying ? "Pause video" : "Play video"}
                onClick={player.togglePlay}
                disabled={!player.selectedVariant}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-warm-white hover:bg-white/10 disabled:opacity-40 cursor-pointer"
              >
                {player.isPlaying ? (
                  <Pause className="h-4 w-4 fill-current" />
                ) : (
                  <Play className="ml-0.5 h-4 w-4 fill-current" />
                )}
              </button>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label={
                    player.muted || player.volume === 0 ? "Unmute" : "Mute"
                  }
                  onClick={player.toggleMute}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-warm-white hover:bg-white/10 cursor-pointer"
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

            {/* Right Group: Anchored CC / Speed / Quality / PiP / Fullscreen */}
            <div
              data-player-menu-root="true"
              className="relative flex shrink-0 items-center gap-0.5 sm:gap-1.5"
            >
              {player.subError && (
                <span className="hidden rounded-full bg-warning/20 px-2 py-0.5 text-[11px] text-gold lg:inline">
                  {player.subError}
                </span>
              )}

              {/* Subtitles Button + Anchored Popover */}
              <div className="sm:relative">
                <button
                  type="button"
                  aria-label="Subtitles menu"
                  aria-expanded={player.activeMenu === "subtitles"}
                  onClick={(e) =>
                    toggleAnchoredMenu("subtitles", e.currentTarget)
                  }
                  className={cn(
                    "inline-flex h-8 items-center gap-1 rounded-full px-2 text-xs font-medium transition-colors cursor-pointer sm:h-9 sm:px-2.5",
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
                    placement={menuPlacement}
                    onSelectTrack={player.selectSubtitleTrack}
                    onRetrySubtitles={player.retrySubtitles}
                    onUpdateStyle={player.updateSubtitleStyle}
                    onChangeOffsetMs={player.setSubOffsetMs}
                  />
                )}
              </div>

              {/* Speed Button + Anchored Popover */}
              <div className="sm:relative">
                <button
                  type="button"
                  aria-label="Playback speed"
                  aria-expanded={player.activeMenu === "speed"}
                  onClick={(e) => toggleAnchoredMenu("speed", e.currentTarget)}
                  className="inline-flex h-8 items-center gap-1 rounded-full px-2 text-xs font-medium text-warm-white/90 hover:bg-white/10 cursor-pointer sm:h-9"
                >
                  <Gauge className="hidden h-3.5 w-3.5 sm:inline" />
                  <span className="tabular-nums">{player.playbackSpeed}x</span>
                </button>

                {player.activeMenu === "speed" && (
                  <SpeedMenuPanel
                    playbackSpeed={player.playbackSpeed}
                    isImmersive={player.isImmersive}
                    placement={menuPlacement}
                    onSelectSpeed={player.setSpeed}
                  />
                )}
              </div>

              {/* Quality Button + Anchored Popover */}
              <div className="sm:relative">
                <button
                  type="button"
                  aria-label="Quality menu"
                  aria-expanded={player.activeMenu === "quality"}
                  onClick={(e) => toggleAnchoredMenu("quality", e.currentTarget)}
                  className="inline-flex h-8 items-center gap-1 rounded-full px-2 text-xs font-medium text-warm-white/90 hover:bg-white/10 cursor-pointer sm:h-9"
                >
                  <Settings className="hidden h-3.5 w-3.5 sm:inline" />
                  <span>{player.selectedVariant?.label || "Quality"}</span>
                </button>

                {player.activeMenu === "quality" && (
                  <QualityMenuPanel
                    streams={streams}
                    selectedVariant={player.selectedVariant}
                    isImmersive={player.isImmersive}
                    placement={menuPlacement}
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
                className="inline-flex h-8 w-8 items-center justify-center rounded-full text-warm-white hover:bg-white/10 cursor-pointer sm:h-9 sm:w-9"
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
          onClick={stopInteractionBubble}
          onPointerUp={stopInteractionBubble}
          onDoubleClick={stopInteractionBubble}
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
            initialProvider={player.bundle?.provider}
          />
        </div>
      </div>

      {/* Compact Title Strip Below Player */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-3 sm:px-0">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-base font-bold text-warm-white sm:text-xl">
              {details.title}
              {player.isSeries ? ` · S${season} E${episode}` : ""}
            </h1>
            {player.fallbackUsed && <Badge variant="gold">Fallback Active</Badge>}
          </div>
          <p className="text-xs text-muted">
            Source:{" "}
            {(player.bundle?.provider || details.provider) === "jsmoviebox"
              ? "JSMovieBox (jsmoviebox)"
              : "MovieBox (moviebox)"}
            {player.selectedVariant ? ` · ${player.selectedVariant.label}` : ""}
            {player.videoDimensions
              ? ` · ${player.videoDimensions.width}×${player.videoDimensions.height}`
              : ""}
          </p>
          {player.qualityNotice && (
            <p className="mt-0.5 text-[11px] text-gold">{player.qualityNotice}</p>
          )}
        </div>

        <div className="flex items-center gap-2">
          {canViewDiagnostics && (
            <Button
              variant="ghost"
              size="sm"
              aria-expanded={diagOpen}
              onClick={() => setDiagOpen((o) => !o)}
              className="text-xs text-muted hover:text-warm-white"
            >
              {diagOpen ? "Hide Diagnostics" : "Stream Diagnostics"}
            </Button>
          )}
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

      {/* Dev/Admin-Only Stream Diagnostics Panel (never exposes signed query tokens) */}
      {canViewDiagnostics && diagOpen && (
        <section
          aria-label="Stream diagnostics"
          className="mt-3 rounded-xl border border-border bg-charcoal/90 p-3 text-xs text-muted sm:p-4"
        >
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
            <span className="font-semibold text-warm-white">
              Dev / Admin Stream Diagnostics
            </span>
            <Badge variant="outline">{player.diagnostics.phase}</Badge>
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-4">
            <div>
              <dt className="text-[10px] uppercase text-muted-2">Provider</dt>
              <dd className="font-mono text-warm-white">{player.diagnostics.provider}</dd>
            </div>
            <div className="col-span-2 sm:col-span-2">
              <dt className="text-[10px] uppercase text-muted-2">Endpoint Host</dt>
              <dd className="truncate font-mono text-warm-white">
                {player.diagnostics.endpointLabel ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] uppercase text-muted-2">API / Sources</dt>
              <dd className="font-mono text-warm-white">
                {player.diagnostics.apiStatus ?? "SSR"} · {player.diagnostics.sourceCount} sources
              </dd>
            </div>
            <div>
              <dt className="text-[10px] uppercase text-muted-2">Selected / Codec</dt>
              <dd className="font-mono text-warm-white">
                {player.diagnostics.selectedQuality ?? "—"} · {player.diagnostics.format ?? "—"} / {player.diagnostics.codec ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] uppercase text-muted-2">Qualities</dt>
              <dd className="font-mono text-warm-white">
                {player.diagnostics.availableQualities.join(", ") || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] uppercase text-muted-2">Startup / Playing</dt>
              <dd className="font-mono text-warm-white tabular-nums">
                {player.diagnostics.startupDurationMs !== null
                  ? `${player.diagnostics.startupDurationMs}ms`
                  : "—"}
                {" / "}
                {player.diagnostics.timeToPlayingMs !== null
                  ? `${player.diagnostics.timeToPlayingMs}ms`
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] uppercase text-muted-2">Video Err / Retries</dt>
              <dd className="font-mono text-warm-white tabular-nums">
                code={player.diagnostics.videoErrorCode ?? "none"} · retry={player.diagnostics.retryCount} · refresh={player.diagnostics.freshUrlRetries}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] uppercase text-muted-2">Fallback Decision</dt>
              <dd className="font-mono text-warm-white">
                {player.diagnostics.fallbackDecision}
              </dd>
            </div>
            {player.diagnostics.probe && (
              <div className="col-span-2 sm:col-span-3">
                <dt className="text-[10px] uppercase text-muted-2">Media Probe</dt>
                <dd className="font-mono text-warm-white">
                  HTTP {player.diagnostics.probe.statusCode ?? "timeout"} ·{" "}
                  {player.diagnostics.probe.contentType ?? "unknown CT"} ·{" "}
                  ranges={player.diagnostics.probe.acceptRanges ?? "none"}{" "}
                  {player.diagnostics.probe.contentRange
                    ? `(${player.diagnostics.probe.contentRange})`
                    : ""}
                </dd>
              </div>
            )}
          </dl>
        </section>
      )}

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
