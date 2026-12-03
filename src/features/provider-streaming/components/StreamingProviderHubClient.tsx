"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Tv,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  ProviderDirectoryItem,
  StreamingCatalogShelf,
  StreamingPlaybackProgressEntry,
  StreamingPostItem,
  StreamingProviderId,
} from "../types";
import {
  buildProviderHref,
  buildProviderTitleHref,
  buildProviderWatchHref,
  formatRemainingDuration,
} from "../utils/route-builders";
import {
  readAllStreamingProgress,
  readSavedStreamingTitles,
  type SavedStreamingTitle,
} from "../utils/storage";
import { StreamingShelfRow } from "./StreamingShelfRow";
import { StreamingPosterCard } from "./StreamingPosterCard";

export interface StreamingShelfWithPosts {
  shelf: StreamingCatalogShelf;
  items: StreamingPostItem[];
  error?: string | null;
  deferred?: boolean;
}

export interface StreamingProviderSectionData {
  providerId: StreamingProviderId;
  shelves: StreamingShelfWithPosts[];
  error?: string | null;
}

interface StreamingProviderHubClientProps {
  directory: ProviderDirectoryItem[];
  initialSections: StreamingProviderSectionData[];
}

function StatusTruthPill({
  status,
}: {
  status?: string | null;
}) {
  const normalized = (status || "untested").toLowerCase();
  if (normalized === "operational") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
        Operational
      </span>
    );
  }
  if (normalized === "degraded" || normalized === "error") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-gold/35 bg-gold/10 px-2 py-0.5 text-[10px] font-semibold text-gold">
        Degraded
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-medium text-muted">
      Untested
    </span>
  );
}

export function StreamingProviderHubClient({
  directory,
  initialSections,
}: StreamingProviderHubClientProps) {
  const [activeProvider, setActiveProvider] =
    useState<StreamingProviderId>("NetflixMirror");
  const [sectionsMap, setSectionsMap] = useState<
    Partial<Record<StreamingProviderId, StreamingProviderSectionData>>
  >(() => {
    const map: Partial<Record<StreamingProviderId, StreamingProviderSectionData>> = {};
    for (const s of initialSections) map[s.providerId] = s;
    return map;
  });
  const [loadingProvider, setLoadingProvider] =
    useState<StreamingProviderId | null>(null);

  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<StreamingPostItem[] | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const shelfAbortRef = useRef<AbortController | null>(null);

  const [savedTitles, setSavedTitles] = useState<SavedStreamingTitle[]>([]);
  const [progressItems, setProgressItems] = useState<
    StreamingPlaybackProgressEntry[]
  >([]);

  useEffect(() => {
    setSavedTitles(readSavedStreamingTitles().slice(0, 12));
    setProgressItems(readAllStreamingProgress().slice(0, 10));
  }, []);

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
      shelfAbortRef.current?.abort();
    };
  }, []);

  const activeMeta =
    directory.find((d) => d.providerId === activeProvider) ?? directory[0];
  const activeSection = sectionsMap[activeProvider];

  // Progressively hydrate deferred shelves for the active provider cleanly (max 2 in flight)
  useEffect(() => {
    const section = sectionsMap[activeProvider];
    if (!section || loadingProvider === activeProvider) return;
    const pendingFilters = section.shelves
      .filter((s) => s.deferred && s.items.length === 0 && !s.error)
      .map((s) => s.shelf);
    if (pendingFilters.length === 0) return;

    shelfAbortRef.current?.abort();
    const controller = new AbortController();
    shelfAbortRef.current = controller;

    (async () => {
      const queue = [...pendingFilters];
      const worker = async () => {
        while (queue.length > 0 && !controller.signal.aborted) {
          const shelf = queue.shift();
          if (!shelf) break;
          try {
            const pRes = await fetch(
              `/api/providers/streaming/${encodeURIComponent(activeProvider)}/posts?filter=${encodeURIComponent(shelf.filter)}&page=1`,
              { signal: controller.signal, cache: "no-store" }
            );
            const pJson = (await pRes.json()) as {
              success?: boolean;
              data?: StreamingPostItem[];
              error?: { message?: string };
            };
            if (controller.signal.aborted) return;
            setSectionsMap((prev) => {
              const cur = prev[activeProvider];
              if (!cur) return prev;
              return {
                ...prev,
                [activeProvider]: {
                  ...cur,
                  shelves: cur.shelves.map((entry) =>
                    entry.shelf.filter === shelf.filter
                      ? pRes.ok && pJson.success && pJson.data
                        ? { shelf, items: pJson.data, deferred: false }
                        : {
                            shelf,
                            items: [],
                            deferred: false,
                            error:
                              pJson.error?.message ||
                              "Shelf temporarily unavailable.",
                          }
                      : entry
                  ),
                },
              };
            });
          } catch (err) {
            if (err instanceof DOMException && err.name === "AbortError") return;
            setSectionsMap((prev) => {
              const cur = prev[activeProvider];
              if (!cur) return prev;
              return {
                ...prev,
                [activeProvider]: {
                  ...cur,
                  shelves: cur.shelves.map((entry) =>
                    entry.shelf.filter === shelf.filter
                      ? {
                          shelf,
                          items: [],
                          deferred: false,
                          error: "Unable to load shelf.",
                        }
                      : entry
                  ),
                },
              };
            });
          }
        }
      };

      await Promise.all([worker(), worker()]);
    })();

    return () => {
      controller.abort();
    };
  }, [activeProvider, sectionsMap, loadingProvider]);

  const reloadProvider = async (providerId: StreamingProviderId) => {
    setLoadingProvider(providerId);
    try {
      const catRes = await fetch(
        `/api/providers/streaming/${encodeURIComponent(providerId)}/catalog`,
        { cache: "no-store" }
      );
      const catJson = (await catRes.json()) as {
        success?: boolean;
        data?: StreamingCatalogShelf[];
        error?: { message?: string };
      };
      if (!catRes.ok || !catJson.success || !catJson.data) {
        throw new Error(
          catJson.error?.message || `Unable to load ${providerId} catalogue.`
        );
      }

      const shelves = await Promise.all(
        catJson.data.map(async (shelf): Promise<StreamingShelfWithPosts> => {
          try {
            const pRes = await fetch(
              `/api/providers/streaming/${encodeURIComponent(providerId)}/posts?filter=${encodeURIComponent(shelf.filter)}&page=1`,
              { cache: "no-store" }
            );
            const pJson = (await pRes.json()) as {
              success?: boolean;
              data?: StreamingPostItem[];
              error?: { message?: string };
            };
            if (!pRes.ok || !pJson.success || !pJson.data) {
              return {
                shelf,
                items: [],
                error: pJson.error?.message || "Shelf temporarily unavailable.",
              };
            }
            return { shelf, items: pJson.data };
          } catch {
            return { shelf, items: [], error: "Unable to load shelf." };
          }
        })
      );

      setSectionsMap((prev) => ({
        ...prev,
        [providerId]: { providerId, shelves, error: null },
      }));
    } catch (err) {
      setSectionsMap((prev) => ({
        ...prev,
        [providerId]: {
          providerId,
          shelves: [],
          error:
            err instanceof Error
              ? err.message
              : `Unable to load ${providerId}.`,
        },
      }));
    } finally {
      setLoadingProvider(null);
    }
  };

  const runSearch = async (qValue: string, providerId: StreamingProviderId) => {
    searchAbortRef.current?.abort();
    const clean = qValue.trim();
    if (!clean) {
      setSearchResults(null);
      setSearchError(null);
      setSearchLoading(false);
      return;
    }

    const controller = new AbortController();
    searchAbortRef.current = controller;
    setSearchLoading(true);
    setSearchError(null);

    try {
      const res = await fetch(
        `/api/providers/streaming/${encodeURIComponent(providerId)}/search?q=${encodeURIComponent(clean)}&page=1`,
        { signal: controller.signal, cache: "no-store" }
      );
      const json = (await res.json()) as {
        success?: boolean;
        data?: StreamingPostItem[];
        error?: { message?: string };
      };
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error?.message || "Search failed.");
      }
      setSearchResults(json.data);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setSearchError(
        err instanceof Error ? err.message : "Unable to search provider."
      );
      setSearchResults([]);
    } finally {
      setSearchLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-8 px-4 py-6 sm:py-8 md:px-8">
      {/* Hub Hero Header */}
      <header className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#E8C4CC]/15 text-[#E8C4CC] border border-[#E8C4CC]/25"
            >
              <Sparkles className="h-5 w-5" />
            </span>
            <div>
              <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-warm-white">
                Streaming Partners
              </h1>
              <p className="text-xs sm:text-sm text-muted">
                Browse Netflix, Disney+, and Prime Video with an isolated native HLS player.
              </p>
            </div>
          </div>

          <Link
            href="/"
            className="text-xs font-medium text-muted hover:text-warm-white"
          >
            Back to ChinnuVerse Home
          </Link>
        </div>

        {/* 3 Independent Provider Gateway Cards */}
        <div className="grid gap-3 sm:grid-cols-3">
          {directory.map((prov) => {
            const isSelected = prov.providerId === activeProvider;
            const statusText = prov.status?.status ?? prov.apiInfo?.status;
            return (
              <div
                key={prov.providerId}
                className={cn(
                  "flex flex-col justify-between gap-3 rounded-2xl border p-4 transition-all bg-gradient-to-br",
                  prov.brandTintClass,
                  isSelected
                    ? "border-[#E8C4CC]/70 shadow-lg ring-1 ring-[#E8C4CC]/30"
                    : "border-white/10 hover:border-white/25"
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveProvider(prov.providerId);
                      setSearchResults(null);
                      setSearchError(null);
                      if (!sectionsMap[prov.providerId]) {
                        void reloadProvider(prov.providerId);
                      }
                      if (query.trim()) {
                        void runSearch(query, prov.providerId);
                      }
                    }}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
                  >
                    {prov.apiInfo?.icon ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={prov.apiInfo.icon}
                        alt={`${prov.displayName} icon`}
                        className="h-10 w-10 shrink-0 rounded-xl bg-black/50 object-cover p-1 border border-white/10"
                      />
                    ) : (
                      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-black/50 text-warm-white">
                        <Tv className="h-5 w-5" />
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="font-semibold text-warm-white truncate">
                        {prov.displayName}
                      </p>
                      <p className="text-[11px] text-muted truncate">
                        {prov.tagline}
                      </p>
                    </div>
                  </button>
                  <StatusTruthPill status={statusText} />
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                  <span className="font-mono text-[11px] text-white/55">
                    {prov.providerId}
                  </span>
                  <Link
                    href={buildProviderHref(prov.providerId)}
                    className="inline-flex items-center gap-1 font-medium text-[#E8C4CC] hover:underline"
                  >
                    Open {prov.displayName}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </header>

      {/* Continue Watching & Saved Streaming Titles (Local Isolated Store) */}
      {(progressItems.length > 0 || savedTitles.length > 0) && (
        <section className="space-y-4">
          {progressItems.length > 0 && (
            <div className="space-y-2.5">
              <h2 className="text-base sm:text-lg font-semibold text-warm-white">
                Resume Streaming
              </h2>
              <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
                {progressItems.map((entry) => {
                  const remaining = formatRemainingDuration(
                    entry.durationSeconds - entry.positionSeconds
                  );
                  const pct = Math.min(
                    100,
                    Math.max(
                      3,
                      Math.round(
                        (entry.positionSeconds / entry.durationSeconds) * 100
                      )
                    )
                  );
                  return (
                    <Link
                      key={entry.key}
                      href={buildProviderWatchHref({
                        providerId: entry.providerId,
                        link: entry.episodeLink,
                        titleLink: entry.titleLink,
                        type: entry.mediaType,
                        title: entry.title,
                        episodeLabel: entry.episodeLabel,
                        seasonIndex: entry.seasonIndex,
                        episodeIndex: entry.episodeIndex,
                        image: entry.image,
                      })}
                      className="group flex w-64 shrink-0 items-center gap-3 rounded-2xl border border-white/10 bg-[#151519] p-3 transition-colors hover:border-[#E8C4CC]/50"
                    >
                      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E8C4CC] text-[#171014]">
                        <Play className="h-4 w-4 fill-current" />
                      </span>
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="truncate text-xs font-semibold text-warm-white">
                          {entry.title}
                        </p>
                        <p className="truncate text-[11px] text-muted">
                          {entry.episodeLabel ? `${entry.episodeLabel} · ` : ""}
                          {remaining}
                        </p>
                        <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
                          <div
                            className="h-full rounded-full bg-[#E8C4CC]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {savedTitles.length > 0 && (
            <div className="space-y-2.5">
              <h2 className="flex items-center gap-2 text-base sm:text-lg font-semibold text-warm-white">
                <Bookmark className="h-4 w-4 text-[#E8C4CC]" />
                Saved Streaming Titles
              </h2>
              <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
                {savedTitles.map((saved) => (
                  <Link
                    key={saved.id}
                    href={buildProviderTitleHref(saved.providerId, saved.link)}
                    className="w-28 sm:w-32 shrink-0 group"
                  >
                    <div className="aspect-[2/3] overflow-hidden rounded-xl border border-white/10 bg-[#151519]">
                      {saved.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={saved.image}
                          alt={saved.title}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center p-2 text-center text-[11px] text-muted">
                          {saved.title}
                        </div>
                      )}
                    </div>
                    <p className="mt-1 truncate text-xs text-warm-white/90">
                      {saved.title}
                    </p>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Quick Search within selected Provider */}
      <section aria-label="Search streaming provider" className="space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch(query, activeProvider);
          }}
          className="flex flex-wrap items-center gap-2.5"
        >
          <div className="relative flex flex-1 min-w-[220px] items-center rounded-2xl border border-white/15 bg-[#151519] px-3.5 h-11 focus-within:border-[#E8C4CC]">
            <Search className="h-4 w-4 shrink-0 text-muted" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search inside ${activeMeta?.displayName || activeProvider}...`}
              aria-label={`Search ${activeMeta?.displayName || activeProvider}`}
              className="h-full w-full bg-transparent px-2.5 text-sm text-warm-white placeholder:text-muted-2 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear provider search"
                onClick={() => {
                  setQuery("");
                  setSearchResults(null);
                  setSearchError(null);
                }}
                className="p-1 text-muted hover:text-warm-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={searchLoading}
            className="inline-flex h-11 items-center gap-2 rounded-2xl bg-[#E8C4CC] px-5 text-sm font-semibold text-[#171014] transition hover:opacity-90 disabled:opacity-60 cursor-pointer"
          >
            {searchLoading ? "Searching..." : "Search"}
          </button>
        </form>

        {searchError && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-gold/30 bg-gold/10 p-3.5 text-sm text-gold">
            <span>{searchError}</span>
            <button
              type="button"
              onClick={() => void runSearch(query, activeProvider)}
              className="rounded-full border border-gold/40 px-3 py-1 text-xs font-medium cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {searchResults !== null && !searchError && (
          <div className="space-y-3 rounded-2xl border border-white/10 bg-[#121216] p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm sm:text-base font-semibold text-warm-white">
                {searchResults.length > 0
                  ? `${activeMeta?.displayName} results for "${query.trim()}"`
                  : `No ${activeMeta?.displayName} matches for "${query.trim()}"`}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setSearchResults(null);
                  setQuery("");
                }}
                className="text-xs text-muted hover:text-warm-white cursor-pointer"
              >
                Close results
              </button>
            </div>
            {searchResults.length > 0 && (
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
                {searchResults.map((item) => (
                  <StreamingPosterCard
                    key={`search:${activeProvider}:${item.link}`}
                    providerId={activeProvider}
                    item={item}
                    defaultAspect={activeMeta?.cardAspect ?? "poster"}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Active Provider Shelves */}
      <section aria-label={`${activeMeta?.displayName || activeProvider} catalogue`} className="space-y-7">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg sm:text-xl font-bold text-warm-white">
              {activeMeta?.displayName} Catalogue
            </h2>
            <StatusTruthPill status={activeMeta?.status?.status ?? activeMeta?.apiInfo?.status} />
          </div>
          <Link
            href={buildProviderHref(activeProvider)}
            className="text-xs font-medium text-[#E8C4CC] hover:underline"
          >
            View dedicated {activeMeta?.displayName} page →
          </Link>
        </div>

        {loadingProvider === activeProvider ? (
          <div className="space-y-6">
            {Array.from({ length: 3 }).map((_, idx) => (
              <StreamingShelfRow
                key={idx}
                providerId={activeProvider}
                title="Loading catalogue..."
                filter=""
                items={[]}
                cardAspect={activeMeta?.cardAspect}
                loading
              />
            ))}
          </div>
        ) : activeSection?.error ? (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#151519] p-5">
            <div className="flex items-center gap-3 text-sm text-warm-white/85">
              <AlertTriangle className="h-5 w-5 text-gold shrink-0" />
              <span>{activeSection.error}</span>
            </div>
            <button
              type="button"
              onClick={() => void reloadProvider(activeProvider)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#E8C4CC] px-4 py-2 text-xs font-semibold text-[#171014] cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry {activeMeta?.displayName}
            </button>
          </div>
        ) : !activeSection || activeSection.shelves.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-[#151519] p-6 text-center text-sm text-muted">
            No shelves available for {activeMeta?.displayName} right now.
          </div>
        ) : (
          <div className="space-y-8">
            {activeSection.shelves.map((entry) => (
              <StreamingShelfRow
                key={`${activeProvider}:${entry.shelf.filter}`}
                providerId={activeProvider}
                title={entry.shelf.title}
                filter={entry.shelf.filter}
                items={entry.items}
                loading={Boolean(entry.deferred)}
                cardAspect={activeMeta?.cardAspect}
                error={entry.error}
                onRetry={() => void reloadProvider(activeProvider)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
