"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  AudioLines,
  Captions,
  ChevronLeft,
  Expand,
  Gauge,
  Loader2,
  Lock,
  LockOpen,
  Maximize,
  Minimize,
  Moon,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Smartphone,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { StreamingProviderId } from "../../types";
import { useProviderStreamingPlayer } from "../../hooks/useProviderStreamingPlayer";
import { buildProviderTitleHref, formatPlayerClock } from "../../utils/route-builders";
import { AudioTrackDialog } from "./AudioTrackDialog";
import { SubtitleDialog } from "./SubtitleDialog";
import { PlaybackSpeedDialog } from "./PlaybackSpeedDialog";
import { ServerQualityDialog } from "./ServerQualityDialog";

interface ProviderPlayerShellProps {
  providerId: StreamingProviderId;
  displayName: string;
  streamLink: string;
  titleLink: string;
  mediaType: string;
  title: string;
  episodeLabel?: string;
  seasonIndex?: number;
  episodeIndex?: number;
  image?: string;
  preferredServerName?: string;
}

export function ProviderPlayerShell(props: ProviderPlayerShellProps) {
  const router = useRouter();
  const [hintDismissed, setHintDismissed] = useState(false);
  const backHref = buildProviderTitleHref(
    props.providerId,
    props.titleLink || props.streamLink
  );

  const player = useProviderStreamingPlayer({
    providerId: props.providerId,
    streamLink: props.streamLink,
    titleLink: props.titleLink,
    mediaType: props.mediaType,
    title: props.title,
    episodeLabel: props.episodeLabel,
    seasonIndex: props.seasonIndex,
    episodeIndex: props.episodeIndex,
    image: props.image,
    preferredServerName: props.preferredServerName,
  });

  // Desktop keyboard shortcuts (disabled when locked except Escape / navigation)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }

      if (e.key === "Escape") {
        if (player.activeDialog) {
          player.setActiveDialog(null);
          return;
        }
        if (player.locked) {
          player.setLocked(false);
          player.setControlsVisible(true);
          return;
        }
      }

      if (player.locked || player.activeDialog) return;

      if (e.key === " " || e.key.toLowerCase() === "k") {
        e.preventDefault();
        player.togglePlay();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        player.seekBy(-10);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        player.seekBy(10);
      } else if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        void player.toggleFullscreen();
      } else if (e.key.toLowerCase() === "l") {
        e.preventDefault();
        player.setLocked(true);
      } else if (e.key.toLowerCase() === "c") {
        e.preventDefault();
        player.setActiveDialog("subtitle");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [player]);

  const progressPct =
    player.duration > 0
      ? Math.min(100, Math.max(0, (player.currentTime / player.duration) * 100))
      : 0;
  const bufferedPct =
    player.duration > 0
      ? Math.min(100, Math.max(0, (player.bufferedEnd / player.duration) * 100))
      : 0;

  const showControls =
    !player.locked &&
    (player.controlsVisible ||
      !player.isPlaying ||
      Boolean(player.activeDialog) ||
      (player.isMobileViewport &&
        player.isPortrait &&
        player.orientationStatus !== "locked"));

  const activeError = player.resolveError || player.playbackError;
  const isPortraitFallback =
    player.isMobileViewport &&
    player.isPortrait &&
    player.orientationStatus !== "locked";

  const handleBackExit = () => {
    player.restoreOrientation();
    if (window.history.length > 1) {
      router.back();
    } else {
      router.push(backHref);
    }
  };

  const renderVideoStageOverlays = () => (
    <>
      {player.nightDim && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 bg-black/30"
        />
      )}

      {showControls && !isPortraitFallback && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 z-20 h-28 bg-gradient-to-b from-black/85 via-black/40 to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-36 bg-gradient-to-t from-black/90 via-black/45 to-transparent"
          />
        </>
      )}

      {!activeError && (player.resolving || player.buffering) ? (
        <div className="pointer-events-none absolute inset-0 z-25 flex items-center justify-center">
          <div className="flex flex-col items-center gap-2 rounded-2xl bg-black/80 px-5 py-4">
            <Loader2 className="h-9 w-9 sm:h-10 sm:w-10 animate-spin text-white" />
            <span className="text-xs font-medium text-white/80">
              {player.resolving
                ? `Resolving ${props.displayName} stream...`
                : "Buffering..."}
            </span>
          </div>
        </div>
      ) : (
        showControls &&
        !activeError && (
          <div className="pointer-events-none absolute inset-0 z-25 flex items-center justify-center gap-8 sm:gap-16 md:gap-24">
            <button
              type="button"
              aria-label="Rewind 10 seconds"
              onClick={(e) => {
                e.stopPropagation();
                player.seekBy(-10);
              }}
              className="pointer-events-auto relative inline-flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-full text-white/95 transition hover:bg-white/10 active:scale-95 cursor-pointer"
            >
              <RotateCcw className="h-8 w-8 sm:h-10 sm:w-10 stroke-[1.6]" />
              <span className="absolute mt-1 text-[10px] sm:text-[11px] font-bold">
                10
              </span>
            </button>

            <button
              type="button"
              aria-label={player.isPlaying ? "Pause" : "Play"}
              onClick={(e) => {
                e.stopPropagation();
                player.togglePlay();
              }}
              className="pointer-events-auto inline-flex h-14 w-14 sm:h-20 sm:w-20 items-center justify-center rounded-full text-white transition hover:bg-white/10 active:scale-95 cursor-pointer"
            >
              {player.isPlaying ? (
                <Pause className="h-10 w-10 sm:h-14 sm:w-14 fill-white" />
              ) : (
                <Play className="h-10 w-10 sm:h-14 sm:w-14 fill-white" />
              )}
            </button>

            <button
              type="button"
              aria-label="Forward 10 seconds"
              onClick={(e) => {
                e.stopPropagation();
                player.seekBy(10);
              }}
              className="pointer-events-auto relative inline-flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-full text-white/95 transition hover:bg-white/10 active:scale-95 cursor-pointer"
            >
              <RotateCw className="h-8 w-8 sm:h-10 sm:w-10 stroke-[1.6]" />
              <span className="absolute mt-1 text-[10px] sm:text-[11px] font-bold">
                10
              </span>
            </button>
          </div>
        )
      )}

      {player.activeCueText && (
        <div
          aria-live="off"
          className={cn(
            "pointer-events-none absolute inset-x-0 z-25 flex justify-center px-4 sm:px-6 transition-all duration-150",
            isPortraitFallback
              ? "bottom-3"
              : showControls
                ? "bottom-28 sm:bottom-28"
                : "bottom-6 sm:bottom-8"
          )}
        >
          <p className="max-w-2xl whitespace-pre-line rounded-lg bg-black/82 px-3 py-1.5 text-center text-xs sm:text-base md:text-lg font-medium leading-snug text-white shadow-lg">
            {player.activeCueText}
          </p>
        </div>
      )}
    </>
  );

  return (
    <div
      ref={player.containerRef}
      data-testid="provider-streaming-player"
      data-orientation-status={player.orientationStatus}
      data-layout-mode={isPortraitFallback ? "portrait-fallback" : "landscape"}
      className={cn(
        "relative flex w-full overscroll-none touch-manipulation select-none flex-col bg-black text-white",
        isPortraitFallback
          ? "min-h-dvh justify-between overflow-x-clip pt-[env(safe-area-inset-top)] pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          : "h-dvh justify-center overflow-hidden"
      )}
      onMouseMove={() => {
        if (!player.locked) {
          player.setControlsVisible(true);
          player.resetControlsTimer();
        }
      }}
    >
      {/* Lock overlay */}
      {player.locked && (
        <div className="pointer-events-none absolute inset-0 z-30 flex flex-col justify-between p-4 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="flex items-center justify-between">
            <Link
              href={backHref}
              onClick={() => player.restoreOrientation()}
              aria-label="Back to title details"
              className="pointer-events-auto inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/80 text-white border border-white/15"
            >
              <ChevronLeft className="h-5 w-5" />
            </Link>

            <button
              type="button"
              onClick={() => {
                player.setLocked(false);
                player.setControlsVisible(true);
              }}
              aria-label="Unlock player controls"
              className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-white/25 bg-black/85 px-4 py-2 text-xs font-semibold text-white hover:border-[#E8C4CC] cursor-pointer"
            >
              <LockOpen className="h-4 w-4 text-[#E8C4CC]" />
              Tap to unlock
            </button>
          </div>
        </div>
      )}

      {/* Top Bar */}
      {showControls && (
        <header
          className={cn(
            "z-30 flex items-start justify-between gap-3 px-4",
            isPortraitFallback
              ? "py-2.5 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]"
              : "absolute inset-x-0 top-0 pt-[max(0.85rem,env(safe-area-inset-top))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]"
          )}
        >
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              aria-label="Back"
              onClick={handleBackExit}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white/95 hover:bg-white/10 cursor-pointer"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-sm sm:text-base md:text-lg font-semibold leading-tight text-white">
                {props.title}
              </h1>
              <p className="truncate text-xs text-white/65">
                {props.episodeLabel || props.displayName}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <button
              type="button"
              aria-label={player.nightDim ? "Disable screen dim" : "Enable screen dim"}
              aria-pressed={player.nightDim}
              onClick={() => player.setNightDim((v) => !v)}
              className={cn(
                "inline-flex h-9 w-9 items-center justify-center rounded-full transition-colors cursor-pointer",
                player.nightDim ? "bg-white/20 text-[#E8C4CC]" : "text-white/85 hover:bg-white/10"
              )}
            >
              <Moon className="h-4 w-4 sm:h-5 sm:w-5" />
            </button>

            <button
              type="button"
              aria-label="Lock player controls"
              onClick={() => player.setLocked(true)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-white/85 hover:bg-white/10 cursor-pointer"
            >
              <Lock className="h-4 w-4 sm:h-5 sm:w-5" />
            </button>

            <button
              type="button"
              aria-label={player.isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
              onClick={() => void player.toggleFullscreen()}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-white/85 hover:bg-white/10 cursor-pointer"
            >
              {player.isFullscreen ? (
                <Minimize className="h-4 w-4 sm:h-5 sm:w-5" />
              ) : (
                <Maximize className="h-4 w-4 sm:h-5 sm:w-5" />
              )}
            </button>

            {player.engineKind !== "none" && (
              <span
                title={`Active playback engine: ${player.engineKind}`}
                className="hidden min-[440px]:inline-flex items-center rounded border border-white/25 bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-white/90"
              >
                {player.engineKind === "hls.js" ? "HLS" : "Native"}
              </span>
            )}
          </div>
        </header>
      )}

      {/* Video Stage: responsive 16:9 stage in portrait fallback, full-bleed in landscape/desktop */}
      <div
        className={cn(
          "relative flex w-full items-center justify-center overflow-hidden bg-black",
          isPortraitFallback ? "my-auto aspect-video max-h-[62dvh] shrink-0" : "h-full flex-1"
        )}
      >
        <video
          ref={player.videoRef}
          playsInline
          preload="auto"
          onClick={(e) => {
            e.stopPropagation();
            if (player.locked) {
              player.setControlsVisible((v) => !v);
              return;
            }
            player.setControlsVisible((prev) => {
              const next = !prev;
              if (next) player.resetControlsTimer();
              return next;
            });
          }}
          className={cn(
            "h-full w-full bg-black transition-all duration-200",
            player.fitMode === "cover" ? "object-cover" : "object-contain"
          )}
        />
        {renderVideoStageOverlays()}
      </div>

      {/* Concise Landscape Hint & Action when orientation lock is unavailable or rejected in mobile portrait */}
      {isPortraitFallback && !hintDismissed && !activeError && (
        <div
          role="status"
          className="mx-3 mt-2 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-white/12 bg-[#141418] px-3 py-2.5 text-xs text-white/90"
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Smartphone
              aria-hidden="true"
              className="h-4 w-4 shrink-0 rotate-90 text-cinema-red"
            />
            <span className="leading-snug">
              Rotate your device for the best full-screen experience
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              aria-label="Enter landscape fullscreen"
              onClick={() => void player.enterLandscapeFullscreen()}
              className="rounded-full bg-cinema-red px-3.5 py-1.5 text-[11px] font-bold text-white shadow-[var(--cv-shadow-red-glow)] hover:bg-cinema-red-hover cursor-pointer"
            >
              Landscape
            </button>
            <button
              type="button"
              aria-label="Dismiss orientation hint"
              onClick={() => setHintDismissed(true)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-white/60 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Explicit Error Overlay (never silently substitutes providers) */}
      {activeError && (
        <div className="absolute inset-0 z-35 flex items-center justify-center bg-black/90 p-5">
          <div className="w-full max-w-md space-y-4 rounded-3xl border border-white/15 bg-[#16161B] p-6 text-center shadow-2xl">
            <AlertTriangle className="mx-auto h-9 w-9 text-gold" />
            <div className="space-y-1">
              <h2 className="text-base font-bold text-white">
                Playback Unavailable
              </h2>
              <p className="text-xs sm:text-sm text-white/75">{activeError}</p>
            </div>

            <div className="flex flex-wrap justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={player.retryPlayback}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#E8C4CC] px-4 text-xs font-bold text-[#171014] cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Server
              </button>
              <Link
                href={backHref}
                onClick={() => player.restoreOrientation()}
                className="inline-flex h-10 items-center rounded-full border border-white/15 px-4 text-xs font-medium text-white hover:border-[#E8C4CC]"
              >
                Back to Title
              </Link>
            </div>

            {player.servers.length > 1 && (
              <div className="border-t border-white/10 pt-3">
                <p className="mb-2 text-[11px] uppercase tracking-wider text-white/55">
                  Try Another Server
                </p>
                <div className="flex flex-wrap justify-center gap-1.5">
                  {player.servers.map((srv, idx) => (
                    <button
                      key={srv.id}
                      type="button"
                      onClick={() => player.selectServer(idx)}
                      className={cn(
                        "rounded-full border px-3 py-1 text-xs font-medium cursor-pointer",
                        idx === player.selectedServerIdx
                          ? "border-[#E8C4CC] bg-[#E8C4CC]/15 text-[#E8C4CC]"
                          : "border-white/12 bg-white/5 text-white/80 hover:border-white/30"
                      )}
                    >
                      {srv.serverName}
                      {srv.reportedQuality ? ` (${srv.reportedQuality}p)` : ""}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bottom Timeline & Controls Row */}
      {showControls && (
        <footer
          className={cn(
            "z-30 space-y-2.5 px-4",
            isPortraitFallback
              ? "pt-2.5 pb-1 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]"
              : "absolute inset-x-0 bottom-0 pb-[max(0.85rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]"
          )}
        >
          {/* Seek Timeline Row: 00:05:19 [=====o------] 02:25:13 */}
          <div className="flex items-center gap-3">
            <span className="shrink-0 font-mono text-[11px] sm:text-xs font-medium text-white/90 tabular-nums">
              {formatPlayerClock(player.currentTime)}
            </span>

            <div className="relative flex flex-1 items-center">
              <div className="pointer-events-none h-1 w-full overflow-hidden rounded-full bg-white/25">
                <div
                  className="h-full bg-white/35"
                  style={{ width: `${bufferedPct}%` }}
                />
              </div>
              <div
                className="pointer-events-none absolute left-0 h-1 rounded-full bg-[#E8C4CC]"
                style={{ width: `${progressPct}%` }}
              />
              <input
                type="range"
                min={0}
                max={player.duration > 0 ? player.duration : 100}
                step={0.5}
                value={Math.min(player.currentTime, player.duration || 100)}
                aria-label="Seek timeline"
                onChange={(e) => player.seekTo(Number(e.target.value))}
                className="absolute inset-0 h-6 w-full cursor-pointer opacity-0"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 rounded-full bg-white shadow"
                style={{ left: `${progressPct}%` }}
              />
            </div>

            <span className="shrink-0 font-mono text-[11px] sm:text-xs font-medium text-white/90 tabular-nums">
              {formatPlayerClock(player.duration)}
            </span>
          </div>

          {/* Control Bar Actions Row matching n1.jpg with balanced 3x2 wrapping on narrow portrait */}
          <div className="grid grid-cols-3 gap-1 pt-0.5 text-[11px] text-white/90 sm:flex sm:flex-wrap sm:items-center sm:justify-around sm:gap-4 sm:text-xs">
            <button
              type="button"
              aria-label="Audio tracks"
              onClick={() => player.setActiveDialog("audio")}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 py-1 hover:bg-white/10 cursor-pointer"
            >
              <AudioLines className="h-4 w-4 shrink-0" />
              <span className="max-w-[85px] truncate">{player.activeAudioLabel}</span>
            </button>

            <button
              type="button"
              aria-label="Subtitles"
              onClick={() => player.setActiveDialog("subtitle")}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 py-1 hover:bg-white/10 cursor-pointer"
            >
              <Captions className="h-4 w-4 shrink-0" />
              <span className="max-w-[95px] truncate">{player.activeSubtitleLabel}</span>
            </button>

            <button
              type="button"
              aria-label="Playback speed"
              onClick={() => player.setActiveDialog("speed")}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 py-1 hover:bg-white/10 cursor-pointer"
            >
              <Gauge className="h-4 w-4 shrink-0" />
              <span>{player.playbackRate}x</span>
            </button>

            {player.isPipSupported && (
              <button
                type="button"
                aria-label="Picture in Picture"
                aria-pressed={player.isPipActive}
                onClick={() => void player.togglePictureInPicture()}
                className={cn(
                  "inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 py-1 hover:bg-white/10 cursor-pointer",
                  player.isPipActive && "text-[#E8C4CC]"
                )}
              >
                <PictureInPicture2 className="h-4 w-4 shrink-0" />
                <span>PIP</span>
              </button>
            )}

            <button
              type="button"
              aria-label="Server and quality"
              onClick={() => player.setActiveDialog("quality")}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 py-1 hover:bg-white/10 cursor-pointer"
            >
              <span className="rounded border border-white/40 px-1 text-[9px] font-bold leading-tight">
                {(player.currentPlayingHeight ??
                  player.selectedServer?.reportedHeight ??
                  720) < 720
                  ? "SD"
                  : "HD"}
              </span>
              <span>{player.activeQualityLabel}</span>
            </button>

            <button
              type="button"
              aria-label={`Aspect ratio mode: ${player.fitMode === "contain" ? "Fit" : "Fill"}`}
              onClick={player.cycleFitMode}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 py-1 hover:bg-white/10 cursor-pointer"
            >
              <Expand className="h-4 w-4 shrink-0" />
              <span>{player.fitMode === "contain" ? "Fit" : "Fill"}</span>
            </button>
          </div>
        </footer>
      )}

      {/* Modal Overlays matching n2.jpg, n3.jpg, n4.jpg, n5.jpg */}
      {player.activeDialog === "audio" && (
        <AudioTrackDialog
          tracks={player.audioTracks}
          selectedTrackId={player.selectedAudioId}
          onSelectTrack={player.selectAudioTrack}
          onClose={() => player.setActiveDialog(null)}
        />
      )}

      {player.activeDialog === "subtitle" && (
        <SubtitleDialog
          subtitles={player.subtitles}
          selectedSubtitleId={player.selectedSubtitleId}
          delaySeconds={player.subtitleDelaySec}
          subtitleError={player.subtitleError}
          onChangeDelay={player.setSubtitleDelaySec}
          onSelectSubtitle={player.selectSubtitleTrack}
          onClose={() => player.setActiveDialog(null)}
        />
      )}

      {player.activeDialog === "speed" && (
        <PlaybackSpeedDialog
          playbackRate={player.playbackRate}
          onChangeRate={player.setSpeed}
          onClose={() => player.setActiveDialog(null)}
        />
      )}

      {player.activeDialog === "quality" && (
        <ServerQualityDialog
          servers={player.servers}
          selectedServerIdx={player.selectedServerIdx}
          variantLevels={player.variantLevels}
          selectedLevelIndex={player.selectedLevelIndex}
          onSelectServer={player.selectServer}
          onSelectLevel={player.selectQualityLevel}
          onClose={() => player.setActiveDialog(null)}
        />
      )}
    </div>
  );
}
