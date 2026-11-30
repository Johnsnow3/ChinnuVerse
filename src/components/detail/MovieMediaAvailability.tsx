"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Download, Lock, Play, Subtitles } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonVariants } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { DownloadManagerModal } from "@/components/downloads/DownloadManagerModal";
import { formatBytes } from "@/lib/downloads/history-store";
import type { MediaResolutionBundle, MovieCard } from "@/types/media";

export function MovieMediaAvailability({
  item,
  bundle,
}: {
  item: MovieCard;
  bundle: MediaResolutionBundle | null;
}) {
  const [downloadOpen, setDownloadOpen] = useState(false);

  if (!bundle) return null;

  const baseWatch = `/watch/${encodeURIComponent(item.provider)}/${encodeURIComponent(
    item.subjectId
  )}?${new URLSearchParams({
    ...(item.detailPath ? { detailPath: item.detailPath } : {}),
  }).toString()}`;

  return (
    <>
      <section
        aria-label="Playback and download availability"
        className="grid gap-6 md:grid-cols-2"
      >
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Play className="h-4 w-4 text-cinema-red" />
              Available Stream Qualities
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {bundle.streams.length === 0 ? (
              <p className="text-sm text-muted">
                No playable stream variants are currently returned by the provider.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {bundle.streams.map((variant) => {
                  const size = formatBytes(variant.sizeBytes);
                  return (
                    <Link
                      key={variant.id || variant.label}
                      href={`${baseWatch}&quality=${encodeURIComponent(
                        String(variant.quality ?? "")
                      )}`}
                      className={buttonVariants({
                        variant: "outline",
                        size: "sm",
                        className: "rounded-xl",
                      })}
                    >
                      <span>{variant.label}</span>
                      {variant.codec && (
                        <span className="text-[10px] uppercase text-muted">
                          {variant.codec}
                        </span>
                      )}
                      {size && (
                        <span className="text-[10px] text-muted-2">{size}</span>
                      )}
                    </Link>
                  );
                })}
              </div>
            )}
            {bundle.captions.length > 0 && (
              <p className="inline-flex items-center gap-1.5 pt-1 text-xs text-muted">
                <Subtitles className="h-3.5 w-3.5 text-gold" />
                {bundle.captions.length} subtitle tracks verified for player WebVTT playback
              </p>
            )}
          </CardContent>
        </Card>

        <Card id="downloads">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Download className="h-4 w-4 text-gold" />
              Authorized Downloads
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {bundle.downloads.length === 0 ? (
              <div className="flex items-start gap-2.5 text-sm text-muted">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-muted-2" />
                <span>
                  No unlocked authorized download options are exposed for this title right now.
                </span>
              </div>
            ) : (
              <>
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
                <div className="pt-1">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setDownloadOpen(true)}
                  >
                    <Download className="h-3.5 w-3.5 text-gold" />
                    Choose Quality & Download
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>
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
