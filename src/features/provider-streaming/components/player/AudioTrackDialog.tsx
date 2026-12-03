"use client";

import React from "react";
import { AudioLines, Check, Minus, Plus, Timer } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PlayerAudioOption } from "../../hooks/useProviderStreamingPlayer";
import { PlayerModalContainer } from "./PlayerModalContainer";

interface AudioTrackDialogProps {
  tracks: PlayerAudioOption[];
  selectedTrackId: number;
  onSelectTrack: (trackId: number) => void;
  onClose: () => void;
}

export function AudioTrackDialog({
  tracks,
  selectedTrackId,
  onSelectTrack,
  onClose,
}: AudioTrackDialogProps) {
  return (
    <PlayerModalContainer title="Audio" onClose={onClose}>
      <div className="space-y-2.5">
        {/* Audio Delay — honestly disabled because HTMLMediaElement does not expose real independent audio offset */}
        <div
          aria-disabled="true"
          className="flex items-center justify-between gap-3 rounded-2xl border border-white/8 bg-[#202024]/70 px-4 py-3 opacity-60"
        >
          <div className="flex items-center gap-3 min-w-0">
            <Timer className="h-5 w-5 shrink-0 text-white/70" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-white">Audio delay</p>
              <p className="text-[11px] text-white/60">
                Locked to stream timeline by browser media engine
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled
              aria-label="Decrease audio delay (unsupported)"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/50 cursor-not-allowed"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="w-12 text-center font-mono text-xs font-medium text-white/75">
              0.00s
            </span>
            <button
              type="button"
              disabled
              aria-label="Increase audio delay (unsupported)"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/50 cursor-not-allowed"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Truthful Audio Tracks discovered from HLS manifest */}
        {tracks.length === 0 ? (
          <div className="rounded-2xl border border-white/8 bg-[#202024] px-4 py-4 text-center text-xs text-white/65">
            Only the embedded default audio stream is exposed by this source.
          </div>
        ) : (
          tracks.map((track) => {
            const active = track.id === selectedTrackId;
            return (
              <button
                key={track.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  onSelectTrack(track.id);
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
                  <AudioLines className="h-5 w-5 shrink-0 text-white/85" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">
                      {track.name}
                    </p>
                    <p className="truncate text-xs text-white/55">
                      {track.details}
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
