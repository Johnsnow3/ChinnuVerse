"use client";

import React from "react";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { PlayerModalContainer } from "./PlayerModalContainer";

const SPEED_PRESETS = [0.25, 0.5, 0.75, 1.0, 1.25, 1.35, 1.5, 1.75, 2.0] as const;

interface PlaybackSpeedDialogProps {
  playbackRate: number;
  onChangeRate: (rate: number) => void;
  onClose: () => void;
}

export function PlaybackSpeedDialog({
  playbackRate,
  onChangeRate,
  onClose,
}: PlaybackSpeedDialogProps) {
  const stepRate = (delta: number) => {
    const next = Math.min(2, Math.max(0.25, Number((playbackRate + delta).toFixed(2))));
    onChangeRate(next);
  };

  return (
    <PlayerModalContainer
      title="Playback speed"
      onClose={onClose}
      maxWidthClass="max-w-[500px]"
    >
      <div className="space-y-5 pt-1">
        <p className="text-center font-mono text-2xl font-bold text-white">
          {playbackRate.toFixed(2)}x
        </p>

        {/* Stepper & Slider row matching n4.jpg */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="Decrease playback speed"
            onClick={() => stepRate(-0.05)}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/12 text-white hover:bg-white/20 cursor-pointer"
          >
            <Minus className="h-4 w-4" />
          </button>

          <input
            type="range"
            min={0.25}
            max={2}
            step={0.05}
            value={playbackRate}
            aria-label="Playback speed slider"
            onChange={(e) => onChangeRate(Number(e.target.value))}
            className="h-3 flex-1 cursor-pointer accent-white"
          />

          <button
            type="button"
            aria-label="Increase playback speed"
            onClick={() => stepRate(0.05)}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/12 text-white hover:bg-white/20 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        {/* Preset pills matching n4.jpg grid */}
        <div className="flex flex-wrap gap-2">
          {SPEED_PRESETS.map((preset) => {
            const active = Math.abs(playbackRate - preset) < 0.01;
            return (
              <button
                key={preset}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  onChangeRate(preset);
                  onClose();
                }}
                className={cn(
                  "rounded-2xl border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer",
                  active
                    ? "border-white bg-white/20 text-white"
                    : "border-white/10 bg-[#232328] text-white/85 hover:border-white/30"
                )}
              >
                <span className="block">{preset}x</span>
                {preset === 1 && (
                  <span className="block text-[10px] font-normal text-white/70">
                    Normal
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </PlayerModalContainer>
  );
}
