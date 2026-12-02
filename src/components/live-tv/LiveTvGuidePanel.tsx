"use client";

import React, { useEffect, useRef, useState } from "react";
import { CalendarClock, Clock, Radio } from "lucide-react";
import type {
  LiveTvApiVersion,
  LiveTvGuidePayload,
  LiveTvGuideProgramme,
} from "@/types/live-tv";

export interface LiveTvGuidePanelProps {
  channelId: string;
  version: LiveTvApiVersion;
  initialGuide?: LiveTvGuidePayload | null;
}

function formatLocalTime(epochSeconds: number, fallbackStr?: string): string {
  if (typeof epochSeconds === "number" && Number.isFinite(epochSeconds) && epochSeconds > 0) {
    try {
      const dt = new Date(epochSeconds * 1000);
      if (!Number.isNaN(dt.getTime())) {
        return new Intl.DateTimeFormat(undefined, {
          hour: "numeric",
          minute: "2-digit",
        }).format(dt);
      }
    } catch {
      // Fall back below
    }
  }
  return fallbackStr || "--:--";
}

function ProgrammeCard({
  label,
  programme,
  isLive,
}: {
  label: string;
  programme: LiveTvGuideProgramme;
  isLive?: boolean;
}) {
  const timeRange = `${formatLocalTime(programme.start, programme.startTime)} – ${formatLocalTime(programme.stop, programme.stopTime)}`;

  return (
    <div
      className={
        isLive
          ? "rounded-2xl border border-cinema-red/50 bg-[#1A1216] p-4 shadow-sm"
          : "rounded-2xl border border-border bg-charcoal p-4"
      }
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={
            isLive
              ? "inline-flex items-center gap-1.5 text-xs font-semibold text-cinema-red"
              : "inline-flex items-center gap-1.5 text-xs font-medium text-muted"
          }
        >
          {isLive ? (
            <span className="h-2 w-2 rounded-full bg-cinema-red animate-pulse" />
          ) : (
            <Clock className="h-3.5 w-3.5" />
          )}
          {label}
        </span>
        {programme.category && (
          <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-medium text-muted">
            {programme.category}
          </span>
        )}
      </div>

      <h3 className="mt-2 font-display text-sm sm:text-base font-semibold text-warm-white line-clamp-1">
        {programme.title}
      </h3>
      <p className="mt-1 font-mono text-xs text-muted">{timeRange}</p>
      {programme.description && (
        <p className="mt-2 text-xs leading-relaxed text-muted line-clamp-2">
          {programme.description}
        </p>
      )}
    </div>
  );
}

export function LiveTvGuidePanel({
  channelId,
  version,
  initialGuide = null,
}: LiveTvGuidePanelProps) {
  const [guide, setGuide] = useState<LiveTvGuidePayload | null>(initialGuide);
  const [loading, setLoading] = useState(!initialGuide);

  const initialKeyRef = useRef(
    initialGuide ? `${initialGuide.channelId}:${version}` : null
  );

  useEffect(() => {
    setGuide(initialGuide);
    if (version !== "v1") {
      setGuide({
        channelId,
        status: "unsupported",
        nowPlaying: null,
        upNext: null,
        upcoming: [],
        guide: [],
        message: "Programme guide is published for supported V1 channels only.",
      });
      setLoading(false);
      return;
    }

    if (initialGuide && initialKeyRef.current === `${channelId}:${version}`) {
      initialKeyRef.current = null;
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    if (!initialGuide) setLoading(true);

    const fetchGuide = async () => {
      try {
        const res = await fetch(
          `/api/live-tv/guide/${encodeURIComponent(channelId)}?version=${encodeURIComponent(version)}`,
          { signal: controller.signal }
        );
        if (!res.ok) {
          if (!controller.signal.aborted && !initialGuide) {
            setGuide({
              channelId,
              status: "unavailable",
              nowPlaying: null,
              upNext: null,
              upcoming: [],
              guide: [],
              message: "Programme guide is currently unavailable.",
            });
          }
          return;
        }
        const data = (await res.json()) as LiveTvGuidePayload;
        if (!controller.signal.aborted) {
          setGuide(data);
        }
      } catch {
        if (!controller.signal.aborted && !initialGuide) {
          setGuide({
            channelId,
            status: "unavailable",
            nowPlaying: null,
            upNext: null,
            upcoming: [],
            guide: [],
            message: "Programme guide could not be loaded right now.",
          });
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    void fetchGuide();
    return () => controller.abort();
  }, [channelId, initialGuide, version]);

  const laterProgrammes = (guide?.upcoming?.length ? guide.upcoming : guide?.guide ?? []).slice(0, 6);

  return (
    <section
      aria-labelledby="live-tv-guide-heading"
      className="space-y-4 rounded-2xl border border-border bg-midnight/70 p-4 sm:p-5"
    >
      <div className="flex items-center gap-2">
        <CalendarClock className="h-4 w-4 text-cinema-red" />
        <h2
          id="live-tv-guide-heading"
          className="font-display text-base font-semibold text-warm-white"
        >
          Programme Guide
        </h2>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="h-24 animate-pulse rounded-2xl bg-charcoal-elevated" />
          <div className="h-24 animate-pulse rounded-2xl bg-charcoal-elevated" />
        </div>
      ) : guide && guide.status === "available" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {guide.nowPlaying && (
              <ProgrammeCard label="Now Playing" programme={guide.nowPlaying} isLive />
            )}
            {guide.upNext && (
              <ProgrammeCard label="Up Next" programme={guide.upNext} />
            )}
          </div>

          {laterProgrammes.length > 0 && (
            <div className="space-y-2 border-t border-border pt-3">
              <p className="text-xs font-medium tracking-wide text-muted uppercase">
                Later Schedule
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {laterProgrammes.map((item, idx) => (
                  <div
                    key={`${item.title}-${item.start}-${idx}`}
                    className="rounded-xl border border-border bg-charcoal/80 px-3 py-2.5"
                  >
                    <p className="truncate text-xs font-semibold text-warm-white">
                      {item.title}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-muted">
                      {formatLocalTime(item.start, item.startTime)} –{" "}
                      {formatLocalTime(item.stop, item.stopTime)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex items-start gap-3 rounded-xl border border-border bg-charcoal/70 px-4 py-3.5 text-xs sm:text-sm text-muted">
          <Radio className="mt-0.5 h-4 w-4 shrink-0 text-cinema-red/75" />
          <p>
            {guide?.message ||
              "No programme schedule is available for this channel right now."}
          </p>
        </div>
      )}
    </section>
  );
}
