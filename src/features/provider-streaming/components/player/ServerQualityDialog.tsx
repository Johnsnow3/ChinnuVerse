"use client";

import React from "react";
import { Check, MonitorPlay, Server, Settings2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ManifestVariantOption } from "../../hooks/useProviderStreamingPlayer";
import type { NormalizedStreamingServer } from "../../types";
import { PlayerModalContainer } from "./PlayerModalContainer";

interface ServerQualityDialogProps {
  servers: NormalizedStreamingServer[];
  selectedServerIdx: number;
  variantLevels: ManifestVariantOption[];
  selectedLevelIndex: number;
  onSelectServer: (idx: number) => void;
  onSelectLevel: (levelIdx: number) => void;
  onClose: () => void;
}

function formatKbps(bitrate: number): string {
  if (!bitrate || bitrate <= 0) return "";
  if (bitrate >= 1_000_000) {
    return `${(bitrate / 1_000_000).toFixed(1)} Mbps`;
  }
  return `${Math.round(bitrate / 1000)} kbps`;
}

export function ServerQualityDialog({
  servers,
  selectedServerIdx,
  variantLevels,
  selectedLevelIndex,
  onSelectServer,
  onSelectLevel,
  onClose,
}: ServerQualityDialogProps) {
  const isAdaptiveAvailable = variantLevels.length > 1;
  const activeServer = servers[selectedServerIdx];

  return (
    <PlayerModalContainer
      title="Server & Quality"
      onClose={onClose}
      maxWidthClass="max-w-[700px]"
    >
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        {/* Left Column: Server selector matching n5.jpg */}
        <div className="space-y-2.5">
          <h3 className="text-center text-sm font-semibold text-white/90">
            Server
          </h3>

          <div className="space-y-2">
            {servers.map((srv, idx) => {
              const active = idx === selectedServerIdx;
              return (
                <button
                  key={srv.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    onSelectServer(idx);
                    onClose();
                  }}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-3 text-left transition-colors cursor-pointer",
                    active
                      ? "border-white bg-[#26262B]"
                      : "border-white/8 bg-[#202024] hover:border-white/25"
                  )}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Server className="h-4 w-4 shrink-0 text-white/75" />
                    <div className="min-w-0 space-y-1">
                      <p className="truncate text-sm font-semibold text-white">
                        {srv.serverName}
                      </p>
                      {srv.reportedQuality && (
                        <span className="inline-block rounded bg-white/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white/90">
                          {srv.reportedQuality}
                        </span>
                      )}
                    </div>
                  </div>

                  {active && (
                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white text-black">
                      <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Column: Manifest Quality levels (truthful only) matching n5.jpg */}
        <div className="space-y-2.5">
          <h3 className="text-center text-sm font-semibold text-white/90">
            Quality
          </h3>

          <div className="space-y-2">
            {isAdaptiveAvailable && (
              <button
                type="button"
                aria-pressed={selectedLevelIndex === -1}
                onClick={() => {
                  onSelectLevel(-1);
                  onClose();
                }}
                className={cn(
                  "flex w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-3 text-left transition-colors cursor-pointer",
                  selectedLevelIndex === -1
                    ? "border-white bg-[#26262B]"
                    : "border-white/8 bg-[#202024] hover:border-white/25"
                )}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Settings2 className="h-4 w-4 shrink-0 text-white/75" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white">Auto</p>
                    <p className="text-[11px] text-white/55">
                      Adaptive HLS ({variantLevels.length} variants)
                    </p>
                  </div>
                </div>
                {selectedLevelIndex === -1 && (
                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white text-black">
                    <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                  </span>
                )}
              </button>
            )}

            {variantLevels.length > 0 ? (
              variantLevels
                .slice()
                .sort((a, b) => b.height - a.height)
                .map((lvl) => {
                  const active = selectedLevelIndex === lvl.index;
                  const metaParts = [
                    formatKbps(lvl.bitrate),
                    lvl.width > 0 && lvl.height > 0
                      ? `${lvl.width}x${lvl.height}`
                      : "",
                  ].filter(Boolean);

                  return (
                    <button
                      key={lvl.index}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        onSelectLevel(lvl.index);
                        onClose();
                      }}
                      className={cn(
                        "flex w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-3 text-left transition-colors cursor-pointer",
                        active
                          ? "border-white bg-[#26262B]"
                          : "border-white/8 bg-[#202024] hover:border-white/25"
                      )}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="inline-flex h-6 min-w-7 items-center justify-center rounded bg-white/15 px-1 text-[10px] font-bold text-white">
                          {lvl.height >= 720 ? "HD" : "SD"}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white">
                            {lvl.label}
                          </p>
                          {metaParts.length > 0 && (
                            <p className="truncate text-[11px] text-white/55">
                              {metaParts.join(" · ")}
                            </p>
                          )}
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
            ) : (
              <div className="flex items-center gap-3 rounded-2xl border border-white bg-[#26262B] px-3.5 py-3">
                <MonitorPlay className="h-4 w-4 shrink-0 text-white/80" />
                <div>
                  <p className="text-sm font-semibold text-white">
                    {activeServer?.reportedQuality
                      ? `Fixed ${activeServer.reportedQuality}p`
                      : "Single stream"}
                  </p>
                  <p className="text-[11px] text-white/55">
                    Select another Server on the left to switch resolution.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </PlayerModalContainer>
  );
}
