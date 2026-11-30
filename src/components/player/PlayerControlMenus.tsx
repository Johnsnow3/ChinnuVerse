"use client";

import React from "react";
import { Check, RefreshCw, RotateCcw } from "lucide-react";
import { PLAYBACK_SPEEDS } from "@/lib/playback/player-utils";
import type { SubtitleFontSize } from "@/lib/playback/progress-store";
import type { PlaybackVariant, SubtitleTrack } from "@/types/media";
import { cn } from "@/lib/utils";

export type MenuPlacement = "above" | "below";

function getAnchoredPlacementClasses(
  placement: MenuPlacement,
  isImmersive: boolean
): string {
  if (isImmersive || placement === "above") {
    return "absolute bottom-full right-0 mb-2 max-h-[min(20rem,calc(100dvh-6.5rem))]";
  }
  return "absolute top-full right-0 mt-2 max-h-[min(21rem,58dvh)]";
}

function stopMenuBubble(e: React.SyntheticEvent) {
  e.stopPropagation();
}

interface SubtitlesMenuProps {
  captions: SubtitleTrack[];
  selectedTrack: SubtitleTrack | null;
  subError: string | null;
  fontSize: SubtitleFontSize;
  bgOpacity: number;
  offsetMs: number;
  isImmersive?: boolean;
  placement?: MenuPlacement;
  onSelectTrack: (track: SubtitleTrack | null) => void;
  onRetrySubtitles?: () => void;
  onUpdateStyle: (patch: {
    subtitleFontSize?: SubtitleFontSize;
    subtitleBgOpacity?: number;
  }) => void;
  onChangeOffsetMs: (updater: (prev: number) => number) => void;
}

export function SubtitlesMenuPanel({
  captions,
  selectedTrack,
  subError,
  fontSize,
  bgOpacity,
  offsetMs,
  isImmersive = false,
  placement = "above",
  onSelectTrack,
  onRetrySubtitles,
  onUpdateStyle,
  onChangeOffsetMs,
}: SubtitlesMenuProps) {
  return (
    <div
      role="menu"
      aria-label="Subtitles options"
      onClick={stopMenuBubble}
      onPointerDown={stopMenuBubble}
      onPointerUp={stopMenuBubble}
      className={cn(
        "z-[60] w-[min(18rem,calc(100vw-1.5rem))] overflow-y-auto rounded-xl border border-white/15 bg-[#121216]/98 p-3 shadow-2xl backdrop-blur-xl",
        getAnchoredPlacementClasses(placement, isImmersive)
      )}
    >
      <div className="mb-2 flex items-center justify-between gap-2 border-b border-white/10 pb-2">
        <span className="text-xs font-semibold tracking-wide text-warm-white">
          Subtitles ({captions.length})
        </span>
        {subError && (
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-error">{subError}</span>
            {onRetrySubtitles && selectedTrack && (
              <button
                type="button"
                aria-label="Retry subtitles"
                onClick={onRetrySubtitles}
                className="inline-flex items-center gap-1 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-warm-white hover:bg-white/20 cursor-pointer"
              >
                <RefreshCw className="h-2.5 w-2.5" />
                Retry
              </button>
            )}
          </div>
        )}
      </div>

      <div className="max-h-36 space-y-1 overflow-y-auto pr-1">
        <button
          type="button"
          onClick={() => onSelectTrack(null)}
          className={cn(
            "flex min-h-9 w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer",
            !selectedTrack
              ? "bg-cinema-red font-semibold text-warm-white"
              : "text-muted hover:bg-white/10 hover:text-warm-white"
          )}
        >
          <span>Off</span>
          {!selectedTrack && <Check className="h-3.5 w-3.5" />}
        </button>

        {captions.length === 0 ? (
          <p className="px-2 py-2 text-xs text-muted">
            No subtitle tracks available for this title.
          </p>
        ) : (
          captions.map((track) => {
            const active = selectedTrack?.id === track.id;
            return (
              <button
                key={track.id}
                type="button"
                onClick={() => onSelectTrack(track)}
                className={cn(
                  "flex min-h-9 w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer",
                  active
                    ? "bg-cinema-red font-semibold text-warm-white"
                    : "text-warm-white/90 hover:bg-white/10"
                )}
              >
                <span className="truncate">{track.languageLabel}</span>
                <span className="ml-2 flex items-center gap-1.5 text-[10px] uppercase opacity-80">
                  {track.languageCode}
                  {active && <Check className="h-3.5 w-3.5" />}
                </span>
              </button>
            );
          })
        )}
      </div>

      {/* Caption Appearance & Sync Offset */}
      <div className="mt-3 space-y-2.5 border-t border-white/10 pt-2.5 text-[11px]">
        <div className="flex items-center justify-between">
          <span className="text-muted">Size</span>
          <div className="flex gap-1">
            {(["sm", "md", "lg"] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => onUpdateStyle({ subtitleFontSize: sz })}
                className={cn(
                  "min-w-8 rounded px-2 py-1 uppercase transition-colors cursor-pointer",
                  fontSize === sz
                    ? "bg-cinema-red font-semibold text-warm-white"
                    : "bg-white/10 text-muted hover:text-warm-white"
                )}
              >
                {sz}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-muted">Backdrop</span>
          <div className="flex gap-1">
            {[0, 0.5, 0.75, 0.95].map((op) => (
              <button
                key={op}
                type="button"
                onClick={() => onUpdateStyle({ subtitleBgOpacity: op })}
                className={cn(
                  "rounded px-1.5 py-1 transition-colors cursor-pointer",
                  bgOpacity === op
                    ? "bg-cinema-red font-semibold text-warm-white"
                    : "bg-white/10 text-muted hover:text-warm-white"
                )}
              >
                {Math.round(op * 100)}%
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-muted">Sync</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                onChangeOffsetMs((o) => Math.max(-10000, o - 500))
              }
              className="rounded bg-white/10 px-2 py-1 text-warm-white hover:bg-white/20 cursor-pointer"
            >
              -0.5s
            </button>
            <button
              type="button"
              title="Reset subtitle offset"
              onClick={() => onChangeOffsetMs(() => 0)}
              className="inline-flex min-w-11 items-center justify-center gap-1 rounded px-1 py-1 text-center tabular-nums text-warm-white hover:bg-white/10 cursor-pointer"
            >
              {(offsetMs / 1000).toFixed(1)}s
              {offsetMs !== 0 && <RotateCcw className="h-2.5 w-2.5 text-muted" />}
            </button>
            <button
              type="button"
              onClick={() => onChangeOffsetMs((o) => Math.min(10000, o + 500))}
              className="rounded bg-white/10 px-2 py-1 text-warm-white hover:bg-white/20 cursor-pointer"
            >
              +0.5s
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface SpeedMenuProps {
  playbackSpeed: number;
  isImmersive?: boolean;
  placement?: MenuPlacement;
  onSelectSpeed: (speed: number) => void;
}

export function SpeedMenuPanel({
  playbackSpeed,
  isImmersive = false,
  placement = "above",
  onSelectSpeed,
}: SpeedMenuProps) {
  return (
    <div
      role="menu"
      aria-label="Playback speed options"
      onClick={stopMenuBubble}
      onPointerDown={stopMenuBubble}
      onPointerUp={stopMenuBubble}
      className={cn(
        "z-[60] w-36 overflow-y-auto rounded-xl border border-white/15 bg-[#121216]/98 p-1.5 shadow-2xl backdrop-blur-xl",
        getAnchoredPlacementClasses(placement, isImmersive)
      )}
    >
      <div className="px-2.5 py-1 text-[10px] font-semibold tracking-wider text-muted-2 uppercase">
        Speed
      </div>
      {PLAYBACK_SPEEDS.map((sp) => {
        const active = playbackSpeed === sp;
        return (
          <button
            key={sp}
            type="button"
            onClick={() => onSelectSpeed(sp)}
            className={cn(
              "flex min-h-9 w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition-colors cursor-pointer",
              active
                ? "bg-cinema-red font-semibold text-warm-white"
                : "text-warm-white/90 hover:bg-white/10"
            )}
          >
            <span>{sp}x</span>
            {active && <Check className="h-3.5 w-3.5" />}
          </button>
        );
      })}
    </div>
  );
}

interface QualityMenuProps {
  streams: PlaybackVariant[];
  selectedVariant: PlaybackVariant | null;
  isImmersive?: boolean;
  placement?: MenuPlacement;
  onSelectVariant: (variant: PlaybackVariant) => void;
}

export function QualityMenuPanel({
  streams,
  selectedVariant,
  isImmersive = false,
  placement = "above",
  onSelectVariant,
}: QualityMenuProps) {
  return (
    <div
      role="menu"
      aria-label="Video quality options"
      onClick={stopMenuBubble}
      onPointerDown={stopMenuBubble}
      onPointerUp={stopMenuBubble}
      className={cn(
        "z-[60] w-48 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl border border-white/15 bg-[#121216]/98 p-1.5 shadow-2xl backdrop-blur-xl",
        getAnchoredPlacementClasses(placement, isImmersive)
      )}
    >
      <div className="px-2.5 py-1 text-[10px] font-semibold tracking-wider text-muted-2 uppercase">
        Available Qualities
      </div>
      {streams.length === 0 ? (
        <p className="px-2.5 py-2 text-xs text-muted">No variants available</p>
      ) : (
        streams.map((v) => {
          const active =
            (v.id && selectedVariant?.id === v.id) ||
            selectedVariant?.label === v.label;
          return (
            <button
              key={v.id || v.label}
              type="button"
              onClick={() => onSelectVariant(v)}
              className={cn(
                "flex min-h-9 w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition-colors cursor-pointer",
                active
                  ? "bg-cinema-red font-semibold text-warm-white"
                  : "text-warm-white/90 hover:bg-white/10"
              )}
            >
              <span className="flex items-center gap-1.5">
                {v.label}
                {v.codec && (
                  <span className="text-[10px] uppercase opacity-75">
                    {v.codec}
                  </span>
                )}
              </span>
              {active && <Check className="h-3.5 w-3.5" />}
            </button>
          );
        })
      )}
    </div>
  );
}
