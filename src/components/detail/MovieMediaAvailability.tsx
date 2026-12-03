"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Check, Download, Lock, Play, Subtitles } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonVariants } from "@/components/ui/Button";
import { DownloadManagerModal } from "@/components/downloads/DownloadManagerModal";
import { formatBytes } from "@/lib/downloads/history-store";
import { cn } from "@/lib/utils";
import type { MediaResolutionBundle, MovieCard } from "@/types/media";

function deriveQualityTier(quality?: number): string | null {
  if (!quality || !Number.isFinite(quality) || quality <= 0) return null;
  if (quality >= 2160) return "4K";
  if (quality >= 1080) return "FHD";
  if (quality >= 720) return "HD";
  return "SD";
}

export function MovieMediaAvailability({
  item,
  bundle,
}: {
  item: MovieCard;
  bundle: MediaResolutionBundle | null;
}) {
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [selectedStreamId, setSelectedStreamId] = useState<string | null>(
    () => bundle?.streams[0]?.id || bundle?.streams[0]?.label || null
  );

  const streams = useMemo(() => bundle?.streams ?? [], [bundle]);
  const selectedVariant = useMemo(
    () =>
      streams.find((v) => (v.id || v.label) === selectedStreamId) ?? streams[0],
    [streams, selectedStreamId]
  );

  if (!bundle) return null;

  const baseWatch = `/watch/${encodeURIComponent(item.provider)}/${encodeURIComponent(
    item.subjectId
  )}?${new URLSearchParams({
    ...(item.detailPath ? { detailPath: item.detailPath } : {}),
  }).toString()}`;

  const selectedWatchHref = selectedVariant
    ? `${baseWatch}&quality=${encodeURIComponent(
        String(selectedVariant.quality ?? "")
      )}`
    : baseWatch;

  return (
    <>
      <section
        aria-label="Playback and download availability"
        className="space-y-4 rounded-2xl border border-white/10 bg-[#121216] p-4 sm:p-5 shadow-[var(--cv-shadow-card)]"
      >
        {/* Header matching Reference Image 3 "Available Stream Qualities" card */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-cinema-red/15 text-cinema-red"
            >
              <Play className="h-4 w-4 fill-current" />
            </span>
            <div>
              <h2 className="font-display text-base sm:text-lg font-bold text-warm-white">
                Available Stream Qualities
              </h2>
              <p className="text-xs text-muted">
                Select a verified playback quality resolved for this title.
              </p>
            </div>
          </div>

          {bundle.downloads.length > 0 && (
            <span className="inline-flex items-center rounded-full border border-cinema-red/40 bg-cinema-red/15 px-3 py-1 text-[11px] font-semibold text-warm-white">
              Downloads Ready
            </span>
          )}
        </div>

        {/* Selectable Playback Quality Cards (real API variants only) */}
        {streams.length === 0 ? (
          <p className="rounded-xl border border-border bg-charcoal/50 p-3.5 text-sm text-muted">
            No playable stream variants are currently returned by the provider.
          </p>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
              {streams.map((variant) => {
                const key = variant.id || variant.label;
                const isSelected =
                  (selectedVariant?.id || selectedVariant?.label) === key;
                const tier = deriveQualityTier(variant.quality);
                const size = formatBytes(variant.sizeBytes);

                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedStreamId(key)}
                    className={cn(
                      "relative flex flex-col items-center justify-center gap-1 rounded-xl border px-3 py-3 text-center transition-all cursor-pointer",
                      isSelected
                        ? "border-cinema-red bg-gradient-to-b from-cinema-red/20 to-[#161215] shadow-[0_0_20px_-6px_rgba(201,29,46,0.55)]"
                        : "border-white/10 bg-[#17171C] hover:border-white/25"
                    )}
                  >
                    {isSelected && (
                      <span
                        aria-hidden="true"
                        className="absolute -right-1.5 -top-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-cinema-red text-white shadow"
                      >
                        <Check className="h-3 w-3 stroke-[3]" />
                      </span>
                    )}

                    <div className="flex items-center gap-1.5">
                      <span className="font-display text-sm font-bold text-warm-white">
                        {variant.label}
                      </span>
                      {tier && (
                        <span
                          className={cn(
                            "rounded px-1.5 py-0.5 text-[10px] font-bold uppercase",
                            isSelected
                              ? "bg-cinema-red text-white"
                              : "bg-white/10 text-muted"
                          )}
                        >
                          {tier}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-1 text-[11px] text-muted">
                      {variant.codec && (
                        <span className="uppercase">{variant.codec}</span>
                      )}
                      {variant.codec && size && <span aria-hidden="true">·</span>}
                      {size && <span className="tabular-nums">{size}</span>}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              {bundle.captions.length > 0 ? (
                <p className="inline-flex items-center gap-1.5 text-xs text-muted">
                  <Subtitles className="h-3.5 w-3.5 text-gold" />
                  {bundle.captions.length} subtitle tracks verified for player WebVTT playback
                </p>
              ) : (
                <span />
              )}

              {selectedVariant && (
                <Link
                  href={selectedWatchHref}
                  className={buttonVariants({
                    variant: "primary",
                    size: "sm",
                    className: "rounded-full",
                  })}
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Watch in {selectedVariant.label}
                </Link>
              )}
            </div>
          </div>
        )}

        {/* Distinct Download Authorization & Offline Options Block */}
        <div
          id="downloads"
          className="space-y-3 border-t border-white/10 pt-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-warm-white">
              <Download className="h-4 w-4 text-gold" />
              Authorized Downloads
            </h3>

            {bundle.downloads.length > 0 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setDownloadOpen(true)}
              >
                <Download className="h-3.5 w-3.5 text-gold" />
                Choose Quality & Download
              </Button>
            )}
          </div>

          {bundle.downloads.length === 0 ? (
            <div className="flex items-start gap-2.5 text-xs sm:text-sm text-muted">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-muted-2" />
              <span>
                No unlocked authorized download options are exposed for this title right now.
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {bundle.downloads.map((dl) => {
                const size = formatBytes(dl.sizeBytes);
                return (
                  <Badge key={dl.id || dl.label} variant="neutral">
                    {dl.label}
                    {size ? ` · ${size}` : ""}
                  </Badge>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <DownloadManagerModal
        open={downloadOpen}
        onClose={() => setDownloadOpen(false)}
        item={item}
        initialVariants={bundle.downloads}
        initialProvider={bundle.provider}
      />
    </>
  );
}
