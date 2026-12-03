"use client";

import React from "react";
import { Captions, CaptionsOff, Check, Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import type { NormalizedStreamingSubtitle } from "../../types";
import { PlayerModalContainer } from "./PlayerModalContainer";

interface SubtitleDialogProps {
  subtitles: NormalizedStreamingSubtitle[];
  selectedSubtitleId: string | null;
  delaySeconds: number;
  subtitleError: string | null;
  onChangeDelay: (nextDelay: number) => void;
  onSelectSubtitle: (subId: string | null) => void;
  onClose: () => void;
}

export function SubtitleDialog({
  subtitles,
  selectedSubtitleId,
  delaySeconds,
  subtitleError,
  onChangeDelay,
  onSelectSubtitle,
  onClose,
}: SubtitleDialogProps) {
  const adjustDelay = (delta: number) => {
    const next = Math.min(15, Math.max(-15, Number((delaySeconds + delta).toFixed(2))));
    onChangeDelay(next);
  };

  return (
    <PlayerModalContainer title="Subtitle" onClose={onClose}>
      <div className="space-y-2.5">
        {/* Live working Subtitle Delay row matching n3.jpg */}
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/8 bg-[#202024] px-4 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <Captions className="h-5 w-5 shrink-0 text-white/80" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white">Subtitle delay</p>
              <p className="text-xs text-white/55">
                {Math.abs(delaySeconds) < 0.01
                  ? "In sync"
                  : delaySeconds > 0
                    ? `Delayed +${delaySeconds.toFixed(2)}s`
                    : `Advanced ${delaySeconds.toFixed(2)}s`}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              aria-label="Decrease subtitle delay by 0.25s"
              onClick={() => adjustDelay(-0.25)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/12 text-white hover:bg-white/20 cursor-pointer"
            >
              <Minus className="h-4 w-4" />
            </button>
            <button
              type="button"
              title="Reset subtitle delay"
              onClick={() => onChangeDelay(0)}
              className="w-14 text-center font-mono text-xs font-medium text-white hover:text-[#E8C4CC] cursor-pointer"
            >
              {delaySeconds >= 0 && delaySeconds > 0 ? "+" : ""}
              {delaySeconds.toFixed(2)}s
            </button>
            <button
              type="button"
              aria-label="Increase subtitle delay by 0.25s"
              onClick={() => adjustDelay(0.25)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/12 text-white hover:bg-white/20 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </div>

        {subtitleError && (
          <div className="rounded-xl border border-gold/30 bg-gold/10 px-3.5 py-2 text-xs text-gold">
            {subtitleError}
          </div>
        )}

        {/* Disabled Row matching n3.jpg */}
        <button
          type="button"
          aria-pressed={selectedSubtitleId === null}
          onClick={() => {
            onSelectSubtitle(null);
            onClose();
          }}
          className={cn(
            "flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition-colors cursor-pointer",
            selectedSubtitleId === null
              ? "border-white bg-[#26262B]"
              : "border-white/8 bg-[#202024] hover:border-white/25"
          )}
        >
          <div className="flex items-center gap-3">
            <CaptionsOff className="h-5 w-5 text-white/80" />
            <span className="text-sm font-semibold text-white">Disabled</span>
          </div>

          {selectedSubtitleId === null && (
            <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white text-black">
              <Check className="h-3.5 w-3.5 stroke-[2.5]" />
            </span>
          )}
        </button>

        {/* Actual returned subtitle tracks */}
        {subtitles.length === 0 ? (
          <div className="rounded-2xl border border-white/8 bg-[#202024] px-4 py-4 text-center text-xs text-white/65">
            No subtitle tracks provided for this server stream.
          </div>
        ) : (
          subtitles.map((sub) => {
            const active = sub.id === selectedSubtitleId;
            return (
              <button
                key={sub.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  onSelectSubtitle(sub.id);
                  onClose();
                }}
                className={cn(
                  "flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition-colors cursor-pointer",
                  active
                    ? "border-white bg-[#26262B]"
                    : "border-white/8 bg-[#202024] hover:border-white/25"
                )}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Captions className="h-5 w-5 shrink-0 text-white/85" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">
                      {sub.label}
                    </p>
                    <p className="truncate text-xs text-white/55">
                      {sub.sourceMimeType} · {sub.language}
                    </p>
                  </div>
                </div>

                {active && (
                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white text-black">
                    <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>
    </PlayerModalContainer>
  );
}
