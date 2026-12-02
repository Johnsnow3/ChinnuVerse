"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Server,
  Tv,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { UseLiveTvPlayerResult } from "@/lib/live-tv/useLiveTvPlayer";
import { cn } from "@/lib/utils";

export interface LiveTvPlayerProps {
  channelName: string;
  logoUrl?: string;
  player: UseLiveTvPlayerResult;
}

function formatOffsetBehindLive(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `-${mins}:${rem.toString().padStart(2, "0")}`;
}

export function LiveTvPlayer({
  channelName,
  logoUrl,
  player,
}: LiveTvPlayerProps) {
  const [controlsVisible, setControlsVisible] = useState(true);
  const [openMenu, setOpenMenu] = useState<"quality" | "server" | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  const isLoadingOverlay =
    player.stage === "listed" ||
    player.stage === "resolving" ||
    player.stage === "resolved" ||
    player.stage === "connecting" ||
    player.stage === "loading" ||
    player.stage === "manifest_loaded" ||
    player.stage === "buffering" ||
    player.stage === "reconnecting";

  const isErrorOverlay =
    player.stage === "unavailable" ||
    player.stage === "unsupported" ||
    player.stage === "error";

  const resetHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }

    setControlsVisible(true);

    if (player.stage === "playing" && openMenu === null) {
      hideTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, 3000);
    }
  }, [openMenu, player.stage]);

  useEffect(() => {
    resetHideTimer();
    return () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
    };
  }, [resetHideTimer]);

  const showOverlayControls =
    controlsVisible ||
    player.stage !== "playing" ||
    openMenu !== null;

  const handleStageClick = () => {
    if (openMenu !== null) {
      setOpenMenu(null);
      resetHideTimer();
      return;
    }

    // On coarse touch devices, first tap wakes hidden controls cleanly
    if (!controlsVisible) {
      resetHideTimer();
      return;
    }

    if (!isErrorOverlay && player.stage !== "resolving") {
      void player.togglePlay();
    }
    resetHideTimer();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape" && openMenu !== null) {
      e.stopPropagation();
      setOpenMenu(null);
      return;
    }
    const targetTag = (e.target as HTMLElement | null)?.tagName;
    if (targetTag === "INPUT" || targetTag === "BUTTON") {
      return;
    }

    if (e.key === " " || e.key.toLowerCase() === "k") {
      e.preventDefault();
      void player.togglePlay();
      resetHideTimer();
    } else if (e.key.toLowerCase() === "m") {
      e.preventDefault();
      player.toggleMute();
      resetHideTimer();
    } else if (e.key.toLowerCase() === "f") {
      e.preventDefault();
      void player.toggleFullscreen();
      resetHideTimer();
    } else if (e.key.toLowerCase() === "r") {
      e.preventDefault();
      player.reloadStream();
      resetHideTimer();
    }
  };

  const dvrDuration = Math.max(0, player.seekEnd - player.seekStart);
  const dvrProgressPct =
    player.isSeekableLive && dvrDuration > 0
      ? Math.min(
          100,
          Math.max(0, ((player.currentTime - player.seekStart) / dvrDuration) * 100)
        )
      : 100;

  return (
    <div
      ref={player.stageContainerRef}
      tabIndex={0}
      aria-label={`${channelName} Live TV Player`}
      data-testid="live-tv-player"
      data-live-stage={player.stage}
      onMouseMove={resetHideTimer}
      onTouchStart={resetHideTimer}
      onFocus={resetHideTimer}
      onMouseLeave={() => {
        if (player.stage === "playing" && openMenu === null) {
          setControlsVisible(false);
        }
      }}
      onClick={handleStageClick}
      onKeyDown={handleKeyDown}
      className={cn(
        "group relative w-full overflow-hidden bg-black select-none outline-none focus-visible:ring-2 focus-visible:ring-cinema-red",
        player.isFullscreen
          ? "h-full w-full rounded-none border-0"
          : "aspect-video rounded-2xl border border-white/10 shadow-[0_24px_80px_rgba(0,0,0,0.75)]"
      )}
    >
      {/* Subtle dark ambient backdrop inside frame behind contained broadcast video */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={logoUrl}
            alt=""
            className="h-full w-full scale-125 object-cover opacity-15 blur-3xl saturate-150"
          />
        ) : (
          <div className="h-full w-full bg-[radial-gradient(ellipse_at_center,rgba(229,9,20,0.14),rgba(0,0,0,0.95)_70%)]" />
        )}
        <div className="absolute inset-0 bg-black/55" />
      </div>

      {/* Dedicated Live TV video element */}
      <video
        ref={player.videoRef}
        playsInline
        preload="auto"
        className="relative z-10 h-full w-full object-contain transition-transform duration-200 ease-out"
        style={{ transform: `scale(${player.zoom})` }}
      />

      {/* Top gradient scrim + channel/LIVE badge + zoom controls */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 bg-gradient-to-b from-black/80 via-black/35 to-transparent px-2.5 pt-2 pb-6 sm:px-5 sm:pt-4 sm:pb-8 transition-opacity duration-200",
          showOverlayControls
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none"
        )}
      >
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-cinema-red px-2 py-0.5 sm:px-2.5 sm:py-1 text-[10px] sm:text-xs font-bold tracking-wider text-white uppercase shadow-md">
            <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
            LIVE
          </span>
          <span className="truncate text-xs sm:text-base font-semibold text-white drop-shadow">
            {channelName}
          </span>
          {player.mutedByAutoplayPolicy && (
            <button
              type="button"
              onClick={player.toggleMute}
              className="hidden sm:inline-flex shrink-0 items-center gap-1 rounded-full border border-white/25 bg-black/65 px-2.5 py-0.5 text-[11px] font-medium text-white hover:border-cinema-red hover:bg-black/85 cursor-pointer"
            >
              <VolumeX className="h-3 w-3 text-cinema-red" />
              Tap to unmute
            </button>
          )}
        </div>

        {/* Top-right zoom control group matching reference player */}
        <div
          aria-label="Video zoom controls"
          className="flex shrink-0 items-center gap-0.5 rounded-full border border-white/15 bg-black/70 p-1 backdrop-blur-md shadow-lg"
        >
          <button
            type="button"
            aria-label="Zoom out"
            title="Zoom out"
            onClick={player.zoomOut}
            disabled={!player.canZoomOut}
            className="inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full text-white/90 transition hover:bg-white/15 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Reset zoom"
            title={
              player.zoom > 1 ? `Reset zoom (${player.zoom}x)` : "Reset zoom"
            }
            onClick={player.resetZoom}
            disabled={player.zoom === 1}
            className="inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full text-white/90 transition hover:bg-white/15 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label="Zoom in"
            title="Zoom in"
            onClick={player.zoomIn}
            disabled={!player.canZoomIn}
            className="inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full text-white/90 transition hover:bg-white/15 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Loading / Buffering / Reconnecting center spinner */}
      {isLoadingOverlay && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black/35 px-4 text-center"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-full border border-white/15 bg-black/75 backdrop-blur-md">
            <span className="h-6 w-6 animate-spin rounded-full border-2 border-cinema-red border-t-transparent" />
          </div>
          <p className="rounded-full bg-black/75 px-3.5 py-1 text-xs sm:text-sm font-medium text-warm-white shadow">
            {player.statusText}
          </p>
        </div>
      )}

      {/* Honest Unavailable / Error state */}
      {isErrorOverlay && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-0 z-30 flex items-center justify-center bg-black/80 px-4 py-6 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#141418]/95 p-5 sm:p-6 text-center shadow-2xl">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-cinema-red/30 bg-cinema-red/15 text-cinema-red">
              {player.stage === "unavailable" ? (
                <Tv className="h-6 w-6" />
              ) : (
                <AlertTriangle className="h-6 w-6" />
              )}
            </div>
            <h2 className="font-display text-base sm:text-lg font-bold text-warm-white">
              {player.stage === "unavailable"
                ? "Channel Temporarily Unavailable"
                : player.stage === "unsupported"
                  ? "Stream Format Not Supported"
                  : "Playback Interrupted"}
            </h2>
            <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-muted">
              {player.errorMessage ||
                "This channel could not be started right now. You can try reloading the stream."}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={player.reloadStream}
                className="inline-flex min-h-10 items-center gap-2 rounded-full bg-cinema-red px-5 text-xs sm:text-sm font-semibold text-white shadow-lg transition hover:bg-cinema-red-hover cursor-pointer"
              >
                <RotateCw className="h-4 w-4" />
                Reload Stream
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom floating pill control bar matching reference screenshot */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "absolute inset-x-2 bottom-2 sm:inset-x-4 sm:bottom-4 z-30 transition-all duration-200",
          showOverlayControls
            ? "translate-y-0 opacity-100 pointer-events-auto"
            : "translate-y-2 opacity-0 pointer-events-none"
        )}
      >
        <div className="relative rounded-2xl border border-white/12 bg-black/75 px-2 py-1.5 sm:px-4 sm:py-2.5 backdrop-blur-md shadow-[0_12px_36px_rgba(0,0,0,0.85)]">
          {/* Row 1 (only when stream actually exposes a >=12s DVR seekable range) */}
          {player.isSeekableLive && (
            <div className="mb-1.5 flex items-center gap-2 px-1 sm:hidden">
              <input
                type="range"
                aria-label="Live DVR timeline mobile"
                min={player.seekStart}
                max={player.seekEnd}
                step={1}
                value={Math.min(
                  player.seekEnd,
                  Math.max(player.seekStart, player.currentTime)
                )}
                onChange={(e) => {
                  player.seekTo(Number.parseFloat(e.target.value));
                  resetHideTimer();
                }}
                style={{
                  background: `linear-gradient(to right, #E50914 ${dvrProgressPct}%, rgba(255,255,255,0.2) ${dvrProgressPct}%)`,
                }}
                className="h-1 w-full cursor-pointer appearance-none rounded-full accent-cinema-red"
              />
              {player.behindLiveSeconds > 15 && (
                <span className="shrink-0 font-mono text-[10px] text-white/80">
                  {formatOffsetBehindLive(player.behindLiveSeconds)}
                </span>
              )}
            </div>
          )}

          {/* Single-row main controls bar (strictly flex-nowrap on mobile & desktop) */}
          <div className="flex flex-nowrap items-center justify-between gap-1 sm:gap-3">
            {/* Left cluster: Play/Pause, Mute + Volume, Desktop DVR seekbar, GO LIVE */}
            <div className="flex min-w-0 sm:flex-1 items-center gap-1 sm:gap-3">
              <button
                type="button"
                aria-label={player.isPlaying ? "Pause live stream" : "Play live stream"}
                onClick={() => {
                  void player.togglePlay();
                  resetHideTimer();
                }}
                className="inline-flex h-8 w-8 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full text-white transition hover:bg-white/15 cursor-pointer"
              >
                {player.isPlaying ? (
                  <Pause className="h-4 w-4 sm:h-5 sm:w-5 fill-current" />
                ) : (
                  <Play className="h-4 w-4 sm:h-5 sm:w-5 fill-current" />
                )}
              </button>

              <button
                type="button"
                aria-label={player.isMuted ? "Unmute" : "Mute"}
                onClick={() => {
                  player.toggleMute();
                  resetHideTimer();
                }}
                className="inline-flex h-8 w-8 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full text-white/90 transition hover:bg-white/15 cursor-pointer"
              >
                {player.isMuted || player.volume === 0 ? (
                  <VolumeX className="h-4 w-4 sm:h-5 sm:w-5 text-cinema-red" />
                ) : (
                  <Volume2 className="h-4 w-4 sm:h-5 sm:w-5" />
                )}
              </button>

              <div className="hidden sm:flex w-16 md:w-20 shrink-0 items-center">
                <input
                  type="range"
                  aria-label="Volume"
                  min={0}
                  max={1}
                  step={0.05}
                  value={player.isMuted ? 0 : player.volume}
                  onChange={(e) => {
                    player.setVolume(Number.parseFloat(e.target.value));
                    resetHideTimer();
                  }}
                  className="h-1 w-full cursor-pointer accent-cinema-red"
                />
              </div>

              {player.isSeekableLive ? (
                <div className="hidden sm:flex min-w-[60px] flex-1 items-center gap-2 px-1">
                  <input
                    type="range"
                    aria-label="Live DVR timeline"
                    min={player.seekStart}
                    max={player.seekEnd}
                    step={1}
                    value={Math.min(
                      player.seekEnd,
                      Math.max(player.seekStart, player.currentTime)
                    )}
                    onChange={(e) => {
                      player.seekTo(Number.parseFloat(e.target.value));
                      resetHideTimer();
                    }}
                    style={{
                      background: `linear-gradient(to right, #E50914 ${dvrProgressPct}%, rgba(255,255,255,0.2) ${dvrProgressPct}%)`,
                    }}
                    className="h-1.5 w-full cursor-pointer appearance-none rounded-full accent-cinema-red"
                  />
                  {player.behindLiveSeconds > 15 && (
                    <span className="shrink-0 font-mono text-[11px] text-white/80">
                      {formatOffsetBehindLive(player.behindLiveSeconds)}
                    </span>
                  )}
                </div>
              ) : (
                <div
                  aria-hidden="true"
                  className="hidden sm:block h-1 flex-1 overflow-hidden rounded-full bg-white/15"
                >
                  <div
                    className={cn(
                      "h-full rounded-full transition-all duration-300",
                      player.isAtLiveEdge ? "w-full bg-cinema-red" : "w-1/2 bg-white/40"
                    )}
                  />
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  void player.goLive();
                  resetHideTimer();
                }}
                className={cn(
                  "inline-flex h-7 sm:h-8 shrink-0 whitespace-nowrap items-center justify-center rounded-full px-2 sm:px-3 text-[10px] sm:text-[11px] font-bold tracking-wider uppercase transition cursor-pointer",
                  player.isAtLiveEdge
                    ? "bg-cinema-red text-white shadow-[0_0_18px_rgba(229,9,20,0.55)]"
                    : "border border-cinema-red/80 bg-cinema-red/20 text-white hover:bg-cinema-red"
                )}
              >
                GO LIVE
              </button>
            </div>

            {/* Right cluster: Optional V2 Server selector, Quality menu, Reload, Fullscreen */}
            <div className="relative flex shrink-0 items-center gap-0.5 sm:gap-2">
              {player.servers.length > 1 && (
                <div className="relative">
                  <button
                    type="button"
                    aria-label="Select stream server"
                    aria-expanded={openMenu === "server"}
                    onClick={() =>
                      setOpenMenu((prev) => (prev === "server" ? null : "server"))
                    }
                    className={cn(
                      "inline-flex h-8 sm:h-9 items-center gap-1 rounded-lg px-1.5 sm:px-2 text-[10px] sm:text-xs font-semibold transition cursor-pointer",
                      openMenu === "server"
                        ? "bg-white/20 text-white"
                        : "text-white/90 hover:bg-white/10"
                    )}
                  >
                    <Server className="h-3.5 w-3.5" />
                    <span className="hidden md:inline">
                      {player.servers.find((s) => s.key === player.selectedServerKey)
                        ?.label ?? "Server"}
                    </span>
                  </button>

                  {openMenu === "server" && (
                    <div
                      role="menu"
                      aria-label="Stream server choices"
                      className="absolute right-0 bottom-full z-40 mb-2 sm:mb-3 max-h-28 sm:max-h-56 w-36 sm:w-44 overflow-y-auto rounded-xl border border-white/15 bg-[#141418]/95 p-1 sm:p-1.5 backdrop-blur-md shadow-2xl"
                    >
                      {player.servers.map((srv) => {
                        const active = srv.key === player.selectedServerKey;
                        return (
                          <button
                            key={srv.key}
                            type="button"
                            role="menuitemradio"
                            aria-checked={active}
                            onClick={() => {
                              player.selectServer(srv.key);
                              setOpenMenu(null);
                              resetHideTimer();
                            }}
                            className={cn(
                              "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 sm:px-3 sm:py-2 text-left text-xs font-semibold transition cursor-pointer",
                              active
                                ? "bg-cinema-red text-white"
                                : "text-white/85 hover:bg-white/10"
                            )}
                          >
                            <span className="truncate">{srv.label}</span>
                            {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Quality menu */}
              <div className="relative">
                <button
                  type="button"
                  aria-label="Stream quality"
                  aria-expanded={openMenu === "quality"}
                  onClick={() =>
                    setOpenMenu((prev) => (prev === "quality" ? null : "quality"))
                  }
                  className={cn(
                    "inline-flex h-8 sm:h-9 items-center rounded-lg px-1.5 sm:px-2.5 text-[10px] sm:text-xs font-bold tracking-wide uppercase transition cursor-pointer",
                    openMenu === "quality"
                      ? "bg-white/20 text-white"
                      : "text-white/95 hover:bg-white/10"
                  )}
                >
                  {player.selectedQualityId === "auto"
                    ? "AUTO"
                    : player.activeQualityLabel}
                </button>

                {openMenu === "quality" && (
                  <div
                    role="menu"
                    aria-label="Stream quality options"
                    className="absolute right-0 bottom-full z-40 mb-2 sm:mb-3 max-h-28 sm:max-h-56 w-28 sm:w-36 overflow-y-auto rounded-xl border border-white/15 bg-[#141418]/95 p-1 sm:p-1.5 backdrop-blur-md shadow-2xl"
                  >
                    {player.qualities.map((option) => {
                      const active = option.id === player.selectedQualityId;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          onClick={() => {
                            player.selectQuality(option.id);
                            setOpenMenu(null);
                            resetHideTimer();
                          }}
                          className={cn(
                            "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 sm:px-3 sm:py-2 text-left text-xs font-semibold transition cursor-pointer",
                            active
                              ? "bg-cinema-red text-white"
                              : "text-white/85 hover:bg-white/10"
                          )}
                        >
                          <span>{option.label}</span>
                          {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <button
                type="button"
                aria-label="Reload stream"
                title="Reload stream"
                onClick={() => {
                  setOpenMenu(null);
                  player.reloadStream();
                  resetHideTimer();
                }}
                className="inline-flex h-8 w-8 sm:h-10 sm:w-10 items-center justify-center rounded-full text-white/90 transition hover:bg-white/15 cursor-pointer"
              >
                <RotateCw className="h-4 w-4" />
              </button>

              <button
                type="button"
                aria-label={player.isFullscreen ? "Exit fullscreen" : "Fullscreen"}
                title={player.isFullscreen ? "Exit fullscreen" : "Fullscreen"}
                onClick={() => {
                  setOpenMenu(null);
                  void player.toggleFullscreen();
                  resetHideTimer();
                }}
                className="inline-flex h-8 w-8 sm:h-10 sm:w-10 items-center justify-center rounded-full text-white/90 transition hover:bg-white/15 cursor-pointer"
              >
                {player.isFullscreen ? (
                  <Minimize className="h-4 w-4 sm:h-5 sm:w-5" />
                ) : (
                  <Maximize className="h-4 w-4 sm:h-5 sm:w-5" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
