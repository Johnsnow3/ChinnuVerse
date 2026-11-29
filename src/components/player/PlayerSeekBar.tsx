"use client";

import React, { useCallback, useRef, useState } from "react";
import { formatClock } from "@/lib/playback/player-utils";
import { cn } from "@/lib/utils";

export interface PlayerSeekBarProps {
  currentTime: number;
  duration: number;
  bufferedTime: number;
  disabled?: boolean;
  onSeek: (nextSeconds: number) => void;
  onScrubStateChange?: (scrubbing: boolean) => void;
}

export function PlayerSeekBar({
  currentTime,
  duration,
  bufferedTime,
  disabled = false,
  onSeek,
  onScrubStateChange,
}: PlayerSeekBarProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dragRatio, setDragRatio] = useState<number | null>(null);

  const validDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;

  const computeRatioFromClientX = useCallback((clientX: number): number => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  }, []);

  const activeRatio =
    isDragging && dragRatio !== null
      ? dragRatio
      : validDuration > 0
        ? Math.min(1, Math.max(0, currentTime / validDuration))
        : 0;

  const bufferedRatio =
    validDuration > 0
      ? Math.min(1, Math.max(0, bufferedTime / validDuration))
      : 0;

  const previewRatio = isDragging ? dragRatio : hoverRatio;
  const previewSeconds =
    previewRatio !== null && validDuration > 0 ? previewRatio * validDuration : null;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || validDuration <= 0) return;
    e.stopPropagation();
    const ratio = computeRatioFromClientX(e.clientX);
    setIsDragging(true);
    setDragRatio(ratio);
    onScrubStateChange?.(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore in synthetic environments
    }
    onSeek(ratio * validDuration);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (validDuration <= 0) return;
    const ratio = computeRatioFromClientX(e.clientX);
    setHoverRatio(ratio);
    if (isDragging) {
      setDragRatio(ratio);
      onSeek(ratio * validDuration);
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    e.stopPropagation();
    const ratio = computeRatioFromClientX(e.clientX);
    if (validDuration > 0) {
      onSeek(ratio * validDuration);
    }
    setIsDragging(false);
    setDragRatio(null);
    onScrubStateChange?.(false);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  };

  return (
    <div
      ref={trackRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onPointerLeave={() => {
        if (!isDragging) setHoverRatio(null);
      }}
      className={cn(
        "group relative flex h-8 w-full touch-none items-center select-none sm:h-9",
        validDuration > 0 && !disabled ? "cursor-pointer" : "cursor-default opacity-60"
      )}
    >
      {/* Floating Preview Timestamp */}
      {previewSeconds !== null && previewRatio !== null && (
        <div
          aria-hidden="true"
          style={{
            left: `${Math.min(92, Math.max(8, previewRatio * 100))}%`,
          }}
          className="pointer-events-none absolute -top-8 -translate-x-1/2 rounded-md border border-white/15 bg-midnight/95 px-2 py-0.5 text-[11px] font-semibold text-warm-white shadow-lg tabular-nums backdrop-blur-sm"
        >
          {formatClock(previewSeconds)}
        </div>
      )}

      {/* Visual Progress Track */}
      <div
        className={cn(
          "relative w-full overflow-hidden rounded-full bg-white/25 transition-all duration-150",
          isDragging ? "h-2" : "h-1 group-hover:h-1.5"
        )}
      >
        {/* Buffered Segment */}
        <div
          aria-hidden="true"
          className="absolute inset-y-0 left-0 rounded-full bg-white/40 transition-[width] duration-150"
          style={{ width: `${bufferedRatio * 100}%` }}
        />

        {/* Played Segment */}
        <div
          aria-hidden="true"
          className="absolute inset-y-0 left-0 rounded-full bg-cinema-red"
          style={{ width: `${activeRatio * 100}%` }}
        />
      </div>

      {/* Red Scrubber Knob */}
      {validDuration > 0 && (
        <div
          aria-hidden="true"
          style={{ left: `${activeRatio * 100}%` }}
          className={cn(
            "pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-cinema-red shadow-[0_0_12px_rgba(201,29,46,0.85)] ring-2 ring-warm-white/90 transition-transform duration-150",
            isDragging
              ? "h-4 w-4 scale-110 opacity-100"
              : "h-3.5 w-3.5 opacity-90 sm:opacity-0 sm:group-hover:opacity-100"
          )}
        />
      )}

      {/* Native Range Input for Keyboard Accessibility & Assistive Tech */}
      <input
        type="range"
        min={0}
        max={validDuration || 100}
        step={1}
        disabled={disabled || validDuration <= 0}
        value={validDuration > 0 ? Math.min(currentTime, validDuration) : 0}
        aria-label="Seek timeline"
        onChange={(e) => {
          if (validDuration <= 0) return;
          onSeek(Number(e.target.value));
        }}
        className="sr-only"
      />
    </div>
  );
}
