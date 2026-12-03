"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  ChevronLeft,
  Copy,
  Download,
  Film,
  Loader2,
  Play,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";
import { cn } from "@/lib/utils";
import { ShareRow } from "@/components/detail/ShareRow";
import type {
  NormalizedStreamingServer,
  NormalizedStreamingSubtitle,
  StreamingEpisodeItem,
  StreamingPlaybackProgressEntry,
  StreamingProviderId,
  StreamingTitleMeta,
} from "../types";
import {
  buildProviderHref,
  buildProviderSearchHref,
  buildProviderTitleHref,
  buildProviderWatchHref,
  formatRemainingDuration,
} from "../utils/route-builders";
import {
  getStreamingTitleProgress,
  isStreamingTitleSaved,
  toggleSavedStreamingTitle,
} from "../utils/storage";

interface StreamingDetailClientProps {
  providerId: StreamingProviderId;
  displayName: string;
  metaLink: string;
  meta: StreamingTitleMeta;
  initialSeasonIndex?: number;
  initialEpisodes: StreamingEpisodeItem[];
  initialEpisodesError?: string | null;
}

export function StreamingDetailClient({
  providerId,
  displayName,
  metaLink,
  meta,
  initialSeasonIndex = 0,
  initialEpisodes,
  initialEpisodesError = null,
}: StreamingDetailClientProps) {
  const router = useRouter();
  const { toast } = useToast();

  const seasonEntries = useMemo(
    () => (meta.linkList || []).filter((e) => Boolean(e.episodesLink)),
    [meta.linkList]
  );

  const directEntries = useMemo(
    () => (meta.linkList || []).flatMap((e) => e.directLinks ?? []),
    [meta.linkList]
  );

  const [selectedSeasonIdx, setSelectedSeasonIdx] = useState(
    Math.min(Math.max(0, initialSeasonIndex), Math.max(0, seasonEntries.length - 1))
  );
  const [episodes, setEpisodes] = useState<StreamingEpisodeItem[]>(initialEpisodes);
  const [episodesLoading, setEpisodesLoading] = useState(false);
  const [episodesError, setEpisodesError] = useState<string | null>(
    initialEpisodesError
  );
  const episodeAbortRef = useRef<AbortController | null>(null);

  const [saved, setSaved] = useState(false);
  const [progress, setProgress] =
    useState<StreamingPlaybackProgressEntry | null>(null);

  // Download / Sources bottom sheet matching n9.jpg
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetTab, setSheetTab] = useState<"video" | "subtitle">("video");
  const [sheetTarget, setSheetTarget] = useState<{
    title: string;
    link: string;
    type: string;
    episodeLabel?: string;
    episodeIndex?: number;
  } | null>(null);
  const [sheetLoading, setSheetLoading] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [sheetServers, setSheetServers] = useState<NormalizedStreamingServer[]>(
    []
  );
  const sheetAbortRef = useRef<AbortController | null>(null);

  const artworkUrl = meta.poster || meta.image;
  const hasRecentBadge = useMemo(
    () => (meta.tags || []).some((t) => /recent/i.test(t)),
    [meta.tags]
  );

  useEffect(() => {
    setSaved(isStreamingTitleSaved(providerId, metaLink));
    setProgress(getStreamingTitleProgress(providerId, metaLink));
  }, [providerId, metaLink]);

  useEffect(() => {
    return () => {
      episodeAbortRef.current?.abort();
      sheetAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!sheetOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSheetOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [sheetOpen]);

  const loadSeasonEpisodes = async (idx: number) => {
    const entry = seasonEntries[idx];
    if (!entry?.episodesLink) return;
    episodeAbortRef.current?.abort();
    const controller = new AbortController();
    episodeAbortRef.current = controller;

    setSelectedSeasonIdx(idx);
    setEpisodesLoading(true);
    setEpisodesError(null);

    const urlParams = new URLSearchParams();
    urlParams.set("link", metaLink);
    urlParams.set("season", String(idx));
    router.replace(`/providers/${encodeURIComponent(providerId)}/title?${urlParams.toString()}`, {
      scroll: false,
    });

    try {
      const res = await fetch(
        `/api/providers/streaming/${encodeURIComponent(providerId)}/episodes?url=${encodeURIComponent(entry.episodesLink)}`,
        { signal: controller.signal, cache: "no-store" }
      );
      const json = (await res.json()) as {
        success?: boolean;
        data?: StreamingEpisodeItem[];
        error?: { message?: string };
      };
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error?.message || "Failed to load episodes.");
      }
      setEpisodes(json.data);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setEpisodesError(
        err instanceof Error ? err.message : "Unable to load episodes."
      );
    } finally {
      setEpisodesLoading(false);
    }
  };

  const openSourcesSheet = async (target: {
    title: string;
    link: string;
    type: string;
    episodeLabel?: string;
    episodeIndex?: number;
  }) => {
    sheetAbortRef.current?.abort();
    const controller = new AbortController();
    sheetAbortRef.current = controller;

    setSheetTarget(target);
    setSheetTab("video");
    setSheetServers([]);
    setSheetError(null);
    setSheetLoading(true);
    setSheetOpen(true);

    try {
      const res = await fetch(
        `/api/providers/streaming/${encodeURIComponent(providerId)}/stream?link=${encodeURIComponent(target.link)}&type=${encodeURIComponent(target.type)}&download=true`,
        { signal: controller.signal, cache: "no-store" }
      );
      const json = (await res.json()) as {
        success?: boolean;
        servers?: NormalizedStreamingServer[];
        error?: { message?: string };
      };
      if (!res.ok || !json.success || !json.servers) {
        throw new Error(json.error?.message || "No sources resolved.");
      }
      setSheetServers(json.servers);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setSheetError(
        err instanceof Error ? err.message : "Unable to resolve sources."
      );
    } finally {
      setSheetLoading(false);
    }
  };

  const dedupedSubtitles: NormalizedStreamingSubtitle[] = useMemo(() => {
    const map = new Map<string, NormalizedStreamingSubtitle>();
    for (const s of sheetServers) {
      for (const sub of s.subtitles) {
        if (!map.has(sub.label)) map.set(sub.label, sub);
      }
    }
    return Array.from(map.values());
  }, [sheetServers]);

  // Determine authoritative Play / Resume target without fabricating episodes or movie links
  const primaryWatchTarget = useMemo(() => {
    if (progress) {
      return {
        isResume: true,
        href: buildProviderWatchHref({
          providerId,
          link: progress.episodeLink,
          titleLink: metaLink,
          type: progress.mediaType,
          title: meta.title,
          episodeLabel: progress.episodeLabel,
          seasonIndex: progress.seasonIndex,
          episodeIndex: progress.episodeIndex,
          image: artworkUrl,
        }),
        titleText: "Resume",
        subText: [
          progress.episodeLabel,
          formatRemainingDuration(progress.durationSeconds - progress.positionSeconds),
        ]
          .filter(Boolean)
          .join(" · "),
      };
    }

    if (seasonEntries.length > 0 && episodes[0]) {
      const firstEp = episodes[0];
      return {
        isResume: false,
        href: buildProviderWatchHref({
          providerId,
          link: firstEp.link,
          titleLink: metaLink,
          type: meta.type || "series",
          title: meta.title,
          episodeLabel: firstEp.title,
          seasonIndex: selectedSeasonIdx,
          episodeIndex: 0,
          image: artworkUrl,
        }),
        titleText: "Watch Now",
        subText: firstEp.title,
      };
    }

    if (directEntries[0]) {
      const d = directEntries[0];
      return {
        isResume: false,
        href: buildProviderWatchHref({
          providerId,
          link: d.link,
          titleLink: metaLink,
          type: d.type || meta.type || "movie",
          title: meta.title,
          image: artworkUrl,
        }),
        titleText: "Play",
        subText: displayName,
      };
    }

    return null;
  }, [
    progress,
    seasonEntries.length,
    episodes,
    directEntries,
    providerId,
    metaLink,
    meta.type,
    meta.title,
    selectedSeasonIdx,
    artworkUrl,
    displayName,
  ]);

  const handleToggleSave = () => {
    const res = toggleSavedStreamingTitle(providerId, {
      link: metaLink,
      title: meta.title,
      image: artworkUrl,
    });
    setSaved(res.saved);
    toast({
      title: res.saved ? "Saved to library" : "Removed from saved",
      description: meta.title,
      tone: res.saved ? "success" : "info",
    });
  };

  return (
    <div className="min-h-screen bg-black pb-12 text-warm-white">
      <div className="mx-auto max-w-[920px]">
        {/* Top Artwork Hero Stage matching n8.jpg */}
        <div className="relative aspect-[16/10] sm:aspect-[16/8] w-full overflow-hidden bg-[#121216]">
          {artworkUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={artworkUrl}
              alt={meta.title}
              className="h-full w-full object-cover object-[50%_20%]"
            />
          ) : (
            <div className="flex h-full items-center justify-center">
              <Film className="h-12 w-12 text-white/25" />
            </div>
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-black via-black/35 to-black/45"
          />

          <Link
            href={buildProviderHref(providerId)}
            aria-label={`Back to ${displayName}`}
            className="absolute left-4 top-4 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/80 text-white border border-white/15 hover:border-[#E8C4CC]"
          >
            <ChevronLeft className="h-5 w-5" />
          </Link>

          {hasRecentBadge && (
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10">
              <span className="rounded-md bg-cinema-red px-3 py-1 text-xs font-semibold text-white shadow">
                Recently added
              </span>
            </div>
          )}
        </div>

        {/* Metadata, Tags, Synopsis & Actions (matching n8.jpg proportions) */}
        <div className="space-y-5 px-4 pt-3 sm:px-6">
          <div className="space-y-2.5">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {meta.title}
            </h1>

            {meta.tags.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {meta.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-lg border border-white/10 bg-[#1B1B20] px-2.5 py-1 text-xs font-medium text-warm-white/90"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>

          <section aria-label="Synopsis" className="space-y-1.5">
            <div className="flex items-center gap-3">
              <h2 className="text-lg font-semibold text-white">Synopsis</h2>
              <span className="text-xs font-medium text-muted">
                {displayName}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-warm-white/80">
              {meta.synopsis || "No synopsis provided by upstream catalog."}
            </p>
            {meta.cast.length > 0 && (
              <p className="pt-1 text-xs text-muted">
                <span className="font-medium text-warm-white/75">Cast: </span>
                {meta.cast.join(", ")}
              </p>
            )}
          </section>

          {/* Search & Save Icon Row matching n8.jpg */}
          <div className="grid grid-cols-2 gap-3 py-1">
            <Link
              href={buildProviderSearchHref(providerId, meta.title)}
              className="flex flex-col items-center justify-center gap-1.5 rounded-2xl py-2.5 text-warm-white/90 transition-colors hover:bg-white/5"
            >
              <Search className="h-6 w-6" />
              <span className="text-xs font-medium">Search</span>
            </Link>

            <button
              type="button"
              onClick={handleToggleSave}
              aria-pressed={saved}
              className="flex flex-col items-center justify-center gap-1.5 rounded-2xl py-2.5 text-warm-white/90 transition-colors hover:bg-white/5 cursor-pointer"
            >
              {saved ? (
                <BookmarkCheck className="h-6 w-6 text-[#E8C4CC]" />
              ) : (
                <Bookmark className="h-6 w-6" />
              )}
              <span className="text-xs font-medium">
                {saved ? "Saved" : "Save"}
              </span>
            </button>
          </div>

          {/* Dusty-Pink Primary / Resume Card matching n8.jpg */}
          {primaryWatchTarget ? (
            <Link
              href={primaryWatchTarget.href}
              className="flex items-center gap-4 rounded-2xl bg-[#E8C4CC] px-5 py-4 text-[#171014] shadow-lg transition hover:opacity-95"
            >
              <Play className="h-5 w-5 shrink-0 fill-current" />
              <div className="min-w-0">
                <p className="text-base font-bold leading-tight">
                  {primaryWatchTarget.titleText}
                </p>
                {primaryWatchTarget.subText && (
                  <p className="mt-0.5 truncate text-xs font-medium text-[#171014]/80">
                    {primaryWatchTarget.subText}
                  </p>
                )}
              </div>
            </Link>
          ) : (
            <div className="rounded-2xl border border-white/10 bg-[#16161B] p-4 text-sm text-muted">
              No playable episodes or direct streams returned for this title.
            </div>
          )}

          <ShareRow
            title={meta.title}
            canonicalPath={buildProviderTitleHref(providerId, metaLink)}
            description={meta.synopsis}
          />

          {/* Movie Direct Source Row when non-episodic */}
          {seasonEntries.length === 0 && directEntries[0] && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#16161B] p-4">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">
                  {directEntries[0].title || meta.title}
                </p>
                <p className="text-xs text-muted">
                  Direct {directEntries[0].type || "movie"} stream
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  void openSourcesSheet({
                    title: meta.title,
                    link: directEntries[0]!.link,
                    type: directEntries[0]!.type || meta.type || "movie",
                  })
                }
                aria-label="Open video and subtitle sources"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[#E8C4CC] hover:bg-white/10 cursor-pointer"
              >
                <Download className="h-5 w-5" />
              </button>
            </div>
          )}

          {/* Authoritative Season Selector + Episodes List matching n8.jpg */}
          {seasonEntries.length > 0 && (
            <section aria-label="Seasons and episodes" className="space-y-3 pt-1">
              <div className="relative">
                <label htmlFor="streaming-season-select" className="sr-only">
                  Select season
                </label>
                <select
                  id="streaming-season-select"
                  value={selectedSeasonIdx}
                  onChange={(e) => void loadSeasonEpisodes(Number(e.target.value))}
                  className="h-12 w-full appearance-none rounded-2xl border border-white/10 bg-[#16161B] px-4 pr-10 text-sm font-medium text-white focus:border-[#E8C4CC] focus:outline-none cursor-pointer"
                >
                  {seasonEntries.map((s, idx) => (
                    <option key={s.episodesLink || s.title} value={idx}>
                      {s.title}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  aria-hidden="true"
                  className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-warm-white/80"
                />
              </div>

              {episodesLoading ? (
                <div className="space-y-2.5">
                  {Array.from({ length: 3 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="h-16 animate-pulse rounded-2xl bg-[#16161B]"
                    />
                  ))}
                </div>
              ) : episodesError ? (
                <div className="flex items-center justify-between rounded-2xl border border-gold/30 bg-gold/10 p-4 text-sm text-gold">
                  <span>{episodesError}</span>
                  <button
                    type="button"
                    onClick={() => void loadSeasonEpisodes(selectedSeasonIdx)}
                    className="inline-flex items-center gap-1 rounded-full border border-gold/40 px-3 py-1 text-xs cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry
                  </button>
                </div>
              ) : episodes.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-[#16161B] p-4 text-sm text-muted">
                  No episodes returned for this season.
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {episodes.map((ep, epIdx) => {
                    const watchUrl = buildProviderWatchHref({
                      providerId,
                      link: ep.link,
                      titleLink: metaLink,
                      type: meta.type || "series",
                      title: meta.title,
                      episodeLabel: ep.title,
                      seasonIndex: selectedSeasonIdx,
                      episodeIndex: epIdx,
                      image: artworkUrl,
                    });

                    return (
                      <li
                        key={ep.link}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-white/5 bg-[#16161B] p-3.5 transition-colors hover:border-white/15"
                      >
                        <Link
                          href={watchUrl}
                          className="flex min-w-0 flex-1 items-center gap-3.5"
                        >
                          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E8C4CC] text-[#171014]">
                            <Play className="h-4 w-4 fill-current" />
                          </span>
                          <span className="truncate text-sm sm:text-base font-medium text-white">
                            {ep.title}
                          </span>
                        </Link>

                        <button
                          type="button"
                          aria-label={`Sources and subtitles for ${ep.title}`}
                          onClick={() =>
                            void openSourcesSheet({
                              title: meta.title,
                              link: ep.link,
                              type: meta.type || "series",
                              episodeLabel: ep.title,
                              episodeIndex: epIdx,
                            })
                          }
                          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#E8C4CC] transition-colors hover:bg-white/10 cursor-pointer"
                        >
                          <Download className="h-5 w-5" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}
        </div>
      </div>

      {/* Bottom Sheet matching n9.jpg: Video | Subtitle sources */}
      {sheetOpen && sheetTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Stream sources and subtitles"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/80"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSheetOpen(false);
          }}
        >
          <div className="w-full max-w-[640px] max-h-[82vh] overflow-y-auto rounded-t-3xl border-t border-white/15 bg-[#1D1619] px-5 pb-8 pt-3 shadow-2xl">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#E8C4CC]/80" />

            <div className="flex items-center justify-between border-b border-white/10">
              <div className="grid flex-1 grid-cols-2">
                <button
                  type="button"
                  onClick={() => setSheetTab("video")}
                  className={cn(
                    "border-b-2 py-3 text-sm font-semibold transition-colors cursor-pointer",
                    sheetTab === "video"
                      ? "border-[#E8C4CC] text-[#E8C4CC]"
                      : "border-transparent text-muted hover:text-white"
                  )}
                >
                  Video
                </button>
                <button
                  type="button"
                  onClick={() => setSheetTab("subtitle")}
                  className={cn(
                    "border-b-2 py-3 text-sm font-semibold transition-colors cursor-pointer",
                    sheetTab === "subtitle"
                      ? "border-[#E8C4CC] text-[#E8C4CC]"
                      : "border-transparent text-muted hover:text-white"
                  )}
                >
                  Subtitle ({dedupedSubtitles.length})
                </button>
              </div>
              <button
                type="button"
                aria-label="Close sources sheet"
                onClick={() => setSheetOpen(false)}
                className="ml-2 inline-flex h-9 w-9 items-center justify-center rounded-full text-muted hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              {sheetLoading ? (
                <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted">
                  <Loader2 className="h-5 w-5 animate-spin text-[#E8C4CC]" />
                  <span>Resolving sources from {displayName}...</span>
                </div>
              ) : sheetError ? (
                <div className="rounded-2xl border border-gold/30 bg-gold/10 p-4 text-sm text-gold">
                  {sheetError}
                </div>
              ) : sheetTab === "video" ? (
                sheetServers.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted">
                    No video servers returned.
                  </p>
                ) : (
                  sheetServers.map((srv) => {
                    const watchSrvUrl = buildProviderWatchHref({
                      providerId,
                      link: sheetTarget.link,
                      titleLink: metaLink,
                      type: sheetTarget.type,
                      title: sheetTarget.title,
                      episodeLabel: sheetTarget.episodeLabel,
                      seasonIndex: selectedSeasonIdx,
                      episodeIndex: sheetTarget.episodeIndex,
                      image: artworkUrl,
                    });

                    return (
                      <div
                        key={srv.id}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#2A2024] p-4"
                      >
                        <div className="space-y-1">
                          <p className="text-sm font-semibold text-white">
                            {srv.serverName}
                          </p>
                          {srv.reportedQuality && (
                            <span className="inline-block rounded-md bg-[#E8C4CC] px-2 py-0.5 text-[11px] font-bold text-[#171014]">
                              {srv.reportedQuality}p
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            aria-label={`Copy playlist URL for ${srv.serverName}`}
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(
                                  `${window.location.origin}${srv.playbackUrl}`
                                );
                                toast({
                                  title: "Playlist URL copied",
                                  description: srv.serverName,
                                  tone: "success",
                                });
                              } catch {
                                toast({ title: "Copy failed", tone: "info" });
                              }
                            }}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[#E8C4CC] hover:bg-white/10 cursor-pointer"
                          >
                            <Copy className="h-4 w-4" />
                          </button>

                          <Link
                            href={`${watchSrvUrl}&server=${encodeURIComponent(srv.serverName)}`}
                            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#E8C4CC] px-3.5 text-xs font-bold text-[#171014]"
                          >
                            <Play className="h-3.5 w-3.5 fill-current" />
                            Watch
                          </Link>
                        </div>
                      </div>
                    );
                  })
                )
              ) : dedupedSubtitles.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted">
                  No subtitle tracks returned for this item.
                </p>
              ) : (
                dedupedSubtitles.map((sub) => (
                  <div
                    key={sub.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#2A2024] p-4"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">
                        {sub.label}
                      </p>
                      <p className="text-xs text-muted">{sub.sourceMimeType}</p>
                    </div>
                    <a
                      href={sub.vttBaseUrl}
                      download={`${meta.title.replace(/[^a-z0-9]+/gi, "_")}-${sub.language || "sub"}.vtt`}
                      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[#E8C4CC] px-3.5 text-xs font-bold text-[#171014]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      WebVTT
                    </a>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
