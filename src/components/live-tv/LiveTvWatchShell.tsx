"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, RotateCw, Server, Tag } from "lucide-react";
import { LiveTvChannelLogo } from "@/components/live-tv/LiveTvChannelLogo";
import { LiveTvGuidePanel } from "@/components/live-tv/LiveTvGuidePanel";
import { LiveTvPlayer } from "@/components/live-tv/LiveTvPlayer";
import { useLiveTvPlayer } from "@/lib/live-tv/useLiveTvPlayer";
import type {
  LiveTvApiVersion,
  LiveTvChannel,
  LiveTvGuidePayload,
} from "@/types/live-tv";

export interface LiveTvWatchShellProps {
  channel: LiveTvChannel;
  version: LiveTvApiVersion;
  backHref: string;
  relatedHrefSuffix: string;
  initialGuide?: LiveTvGuidePayload | null;
  relatedChannels: LiveTvChannel[];
}

export function LiveTvWatchShell({
  channel,
  version,
  backHref,
  relatedHrefSuffix,
  initialGuide = null,
  relatedChannels,
}: LiveTvWatchShellProps) {
  const player = useLiveTvPlayer({
    channelId: channel.id,
    version,
  });

  const displayName = player.resolvedMeta?.name || channel.name;
  const displayCategory = player.resolvedMeta?.category || channel.category;
  const displayLanguage = player.resolvedMeta?.language || channel.language;
  const displayLogo = player.resolvedMeta?.logoUrl || channel.logoUrl;
  const activeServerLabel = player.servers.find(
    (s) => s.key === player.selectedServerKey
  )?.label;

  return (
    <div className="mx-auto max-w-[1360px] px-3 py-4 sm:px-6 lg:px-8 lg:py-6">
      {/* Single clean top navigation bar above player matching concept layout */}
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href={backHref}
            className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full border border-border-strong bg-charcoal px-4 text-xs sm:text-sm font-semibold text-warm-white transition hover:border-cinema-red hover:bg-charcoal-elevated"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </Link>

          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-cinema-red px-2.5 py-1 text-[11px] font-bold tracking-wider text-white uppercase">
            <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
            LIVE
          </span>

          <h1 className="truncate font-display text-base sm:text-xl font-bold text-warm-white">
            {displayName}
          </h1>
        </div>

        <span className="hidden sm:inline-flex items-center rounded-full border border-border bg-charcoal px-3 py-1 font-mono text-[11px] font-semibold text-muted uppercase">
          {version.toUpperCase()} Feed
        </span>
      </div>

      {/* Dedicated Live TV Player (isolated from VOD CinemaPlayerShell) */}
      <LiveTvPlayer
        channelName={displayName}
        logoUrl={displayLogo}
        player={player}
      />

      {/* Below-player metadata strip & quick actions */}
      <div className="mt-4 flex flex-col gap-4 rounded-2xl border border-border bg-charcoal/85 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex min-w-0 items-center gap-3.5">
          <LiveTvChannelLogo name={displayName} logoUrl={displayLogo} size="lg" />
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate font-display text-base sm:text-lg font-bold text-warm-white">
                {displayName}
              </p>
              <span className="rounded-md border border-cinema-red/35 bg-cinema-red/15 px-2 py-0.5 text-[10px] font-bold tracking-wider text-cinema-red uppercase">
                {version.toUpperCase()}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              {displayCategory && (
                <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-midnight px-2.5 py-0.5 text-warm-white/90">
                  <Tag className="h-3 w-3 text-cinema-red" />
                  {displayCategory}
                </span>
              )}
              {displayLanguage && (
                <span className="rounded-md border border-white/10 bg-midnight px-2.5 py-0.5">
                  {displayLanguage}
                </span>
              )}
              {activeServerLabel && player.servers.length > 1 && (
                <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-midnight px-2.5 py-0.5">
                  <Server className="h-3 w-3 text-gold" />
                  {activeServerLabel}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          <button
            type="button"
            onClick={player.reloadStream}
            className="inline-flex min-h-10 items-center gap-2 rounded-full border border-border-strong bg-midnight px-4 text-xs sm:text-sm font-semibold text-warm-white transition hover:border-cinema-red hover:bg-charcoal-elevated cursor-pointer"
          >
            <RotateCw className="h-4 w-4 text-cinema-red" />
            Reload Stream
          </button>
        </div>
      </div>

      {/* Programme Guide (Now Playing / Up Next / Upcoming or honest fallback) */}
      <div className="mt-5">
        <LiveTvGuidePanel
          channelId={channel.id}
          version={version}
          initialGuide={initialGuide}
        />
      </div>

      {/* Related Channels in same category */}
      {relatedChannels.length > 0 && (
        <section
          aria-labelledby="more-in-category-heading"
          className="mt-7 space-y-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2
              id="more-in-category-heading"
              className="font-display text-base sm:text-lg font-bold text-warm-white"
            >
              More in {displayCategory || "Live TV"}
            </h2>
            <Link
              href={backHref}
              className="text-xs font-semibold text-muted transition hover:text-cinema-red"
            >
              See All →
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {relatedChannels.map((item) => (
              <Link
                key={item.id}
                href={`/live-tv/${encodeURIComponent(item.id)}${relatedHrefSuffix}`}
                className="group flex flex-col justify-between rounded-xl border border-border bg-charcoal p-2.5 transition hover:border-cinema-red/70 hover:bg-charcoal-elevated"
              >
                <LiveTvChannelLogo
                  name={item.name}
                  logoUrl={item.logoUrl}
                  size="md"
                  className="h-16"
                />
                <div className="mt-2 space-y-0.5">
                  <p className="line-clamp-1 text-xs font-semibold text-warm-white group-hover:text-white">
                    {item.name}
                  </p>
                  <p className="line-clamp-1 text-[10px] text-muted">
                    {item.category}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
