"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  LayoutGrid,
  MoreVertical,
  Play,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { cn } from "@/lib/utils";
import type {
  ProviderDirectoryItem,
  StreamingCatalogShelf,
  StreamingPlaybackProgressEntry,
  StreamingPostItem,
  StreamingProviderId,
} from "../types";
import {
  buildProviderBrowseHref,
  buildProviderHref,
  buildProviderTitleHref,
  buildProviderWatchHref,
  formatRemainingDuration,
} from "../utils/route-builders";
import {
  readAllStreamingProgress,
  readSavedStreamingTitles,
  removeStreamingProgress,
  type SavedStreamingTitle,
} from "../utils/storage";
import { OttBrandLogo } from "./OttBrandLogo";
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

type PlatformFilter = "ALL" | StreamingProviderId;

interface ProviderVisualTheme {
  borderClass: string;
  glowStyle: string;
  gradientClass: string;
  chipBorderActive: string;
  tagline: string;
}

const PROVIDER_THEMES: Record<StreamingProviderId, ProviderVisualTheme> = {
  NetflixMirror: {
    borderClass:
      "border-[#E50914]/45 hover:border-[#E50914] focus-visible:border-[#E50914]",
    glowStyle:
      "shadow-[0_12px_32px_-14px_rgba(229,9,20,0.6),inset_0_1px_0_rgba(255,255,255,0.08)]",
    gradientClass:
      "bg-gradient-to-br from-[#3D0B12]/90 via-[#170D11] to-[#0E0E12]",
    chipBorderActive: "border-[#E50914]",
    tagline: "Movies, Series & Originals",
  },
  DisneyMirror: {
    borderClass:
      "border-[#1E88E5]/45 hover:border-[#1E88E5] focus-visible:border-[#1E88E5]",
    glowStyle:
      "shadow-[0_12px_32px_-14px_rgba(30,136,229,0.55),inset_0_1px_0_rgba(255,255,255,0.08)]",
    gradientClass:
      "bg-gradient-to-br from-[#0B2349]/90 via-[#0E1629] to-[#0E0E12]",
    chipBorderActive: "border-[#1E88E5]",
    tagline: "Disney, Pixar, Marvel & More",
  },
  PrimeMirror: {
    borderClass:
      "border-[#00A8E1]/45 hover:border-[#00A8E1] focus-visible:border-[#00A8E1]",
    glowStyle:
      "shadow-[0_12px_32px_-14px_rgba(0,168,225,0.55),inset_0_1px_0_rgba(255,255,255,0.08)]",
    gradientClass:
      "bg-gradient-to-br from-[#082C3E]/90 via-[#0D1A23] to-[#0E0E12]",
    chipBorderActive: "border-[#00A8E1]",
    tagline: "Amazon Originals & Blockbusters",
  },
};

export function StreamingProviderHubClient({
  directory,
  initialSections,
}: StreamingProviderHubClientProps) {
  const [platformFilter, setPlatformFilter] = useState<PlatformFilter>("ALL");
  const [activeShelfProvider, setActiveShelfProvider] =
    useState<StreamingProviderId>(directory[0]?.providerId ?? "NetflixMirror");
  const [sectionsMap, setSectionsMap] = useState<
    Partial<Record<StreamingProviderId, StreamingProviderSectionData>>
  >(() => {
    const map: Partial<Record<StreamingProviderId, StreamingProviderSectionData>> = {};
    for (const s of initialSections) map[s.providerId] = s;
    return map;
  });
  const [loadingProviders, setLoadingProviders] = useState<
    Partial<Record<StreamingProviderId, boolean>>
  >({});

  const [heroSlideIdx, setHeroSlideIdx] = useState(0);
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<
    Array<{ providerId: StreamingProviderId; item: StreamingPostItem }> | null
  >(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const shelfAbortRef = useRef<AbortController | null>(null);

  const [savedTitles, setSavedTitles] = useState<SavedStreamingTitle[]>([]);
  const [progressItems, setProgressItems] = useState<
    StreamingPlaybackProgressEntry[]
  >([]);
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);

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

  const loadSingleProviderPreview = useCallback(
    async (providerId: StreamingProviderId, fullCatalog = false) => {
      const brandName =
        directory.find((d) => d.providerId === providerId)?.displayName ||
        "this platform";
      setLoadingProviders((prev) => ({ ...prev, [providerId]: true }));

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
            catJson.error?.message || `Unable to load ${brandName} catalogue.`
          );
        }

        const eagerCount = fullCatalog ? Math.min(catJson.data.length, 2) : 1;
        const eager = catJson.data.slice(0, eagerCount);
        const deferred = catJson.data.slice(eagerCount);

        const loadedEager = await Promise.all(
          eager.map(async (shelf): Promise<StreamingShelfWithPosts> => {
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

        const deferredEntries: StreamingShelfWithPosts[] = deferred.map(
          (shelf) => ({
            shelf,
            items: [],
            deferred: true,
          })
        );

        setSectionsMap((prev) => ({
          ...prev,
          [providerId]: {
            providerId,
            shelves: [...loadedEager, ...deferredEntries],
            error: null,
          },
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
                : `Unable to load ${brandName}.`,
          },
        }));
      } finally {
        setLoadingProviders((prev) => ({ ...prev, [providerId]: false }));
      }
    },
    [directory]
  );

  // Independently hydrate lead showcase shelf for secondary providers once on mount
  // so platform cards, hero backdrop panels, and the All filter fill in without blocking SSR.
  useEffect(() => {
    const missing = directory.filter(
      (entry) => !sectionsMap[entry.providerId] && !loadingProviders[entry.providerId]
    );
    if (missing.length === 0) return;

    const timer = window.setTimeout(() => {
      for (const entry of missing) {
        void loadSingleProviderPreview(entry.providerId, false);
      }
    }, 120);

    return () => window.clearTimeout(timer);
    // Run once for initially missing providers on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Progressively hydrate deferred shelves for the selected shelf provider (max 2 concurrent)
  useEffect(() => {
    const section = sectionsMap[activeShelfProvider];
    if (!section || loadingProviders[activeShelfProvider]) return;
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
              `/api/providers/streaming/${encodeURIComponent(activeShelfProvider)}/posts?filter=${encodeURIComponent(shelf.filter)}&page=1`,
              { signal: controller.signal, cache: "no-store" }
            );
            const pJson = (await pRes.json()) as {
              success?: boolean;
              data?: StreamingPostItem[];
              error?: { message?: string };
            };
            if (controller.signal.aborted) return;
            setSectionsMap((prev) => {
              const cur = prev[activeShelfProvider];
              if (!cur) return prev;
              return {
                ...prev,
                [activeShelfProvider]: {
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
              const cur = prev[activeShelfProvider];
              if (!cur) return prev;
              return {
                ...prev,
                [activeShelfProvider]: {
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
  }, [activeShelfProvider, sectionsMap, loadingProviders]);

  const handleSelectFilter = (next: PlatformFilter) => {
    setPlatformFilter(next);
    if (next !== "ALL") {
      setActiveShelfProvider(next);
      if (!sectionsMap[next] && !loadingProviders[next]) {
        void loadSingleProviderPreview(next, true);
      }
    }
  };

  // Compute artwork candidates per provider strictly from loaded catalogue data
  const artworkByProvider = useMemo(() => {
    const out: Partial<Record<StreamingProviderId, string[]>> = {};
    for (const entry of directory) {
      const imgs: string[] = [];
      const sec = sectionsMap[entry.providerId];
      if (sec) {
        for (const s of sec.shelves) {
          for (const item of s.items) {
            if (item.image && !imgs.includes(item.image)) {
              imgs.push(item.image);
              if (imgs.length >= 4) break;
            }
          }
          if (imgs.length >= 4) break;
        }
      }
      out[entry.providerId] = imgs;
    }
    return out;
  }, [directory, sectionsMap]);

  // Real hero slide count: rotate across real loaded artwork indices when >= 2 slides exist
  const heroSlideCount = useMemo(() => {
    const counts = directory.map((d) => artworkByProvider[d.providerId]?.length ?? 0);
    return Math.min(4, Math.max(1, ...counts));
  }, [directory, artworkByProvider]);

  useEffect(() => {
    if (heroSlideCount <= 1) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setHeroSlideIdx((prev) => (prev + 1) % heroSlideCount);
    }, 5200);
    return () => window.clearInterval(timer);
  }, [heroSlideCount]);

  // Interleave/filter real Trending items for "Trending on OTT"
  const trendingFeed = useMemo(() => {
    if (platformFilter !== "ALL") {
      const items = sectionsMap[platformFilter]?.shelves[0]?.items ?? [];
      return items.map((item) => ({
        providerId: platformFilter,
        item,
      }));
    }

    const queues = directory.map((d) => ({
      providerId: d.providerId,
      items: sectionsMap[d.providerId]?.shelves[0]?.items ?? [],
    }));
    const merged: Array<{ providerId: StreamingProviderId; item: StreamingPostItem }> = [];
    const maxLen = Math.max(0, ...queues.map((q) => q.items.length));
    for (let i = 0; i < maxLen && merged.length < 20; i++) {
      for (const q of queues) {
        const it = q.items[i];
        if (it) {
          merged.push({ providerId: q.providerId, item: it });
        }
      }
    }
    return merged;
  }, [directory, platformFilter, sectionsMap]);

  const activeMeta =
    directory.find((d) => d.providerId === activeShelfProvider) ?? directory[0];
  const activeSection = sectionsMap[activeShelfProvider];

  const runSearch = useCallback(
    async (qValue: string, filterTarget: PlatformFilter) => {
      searchAbortRef.current?.abort();
      const clean = qValue.trim();
      if (!clean) {
        setSearchResults(null);
        setSearchError(null);
        setSearchLoading(false);
        return;
      }

      const targets: StreamingProviderId[] =
        filterTarget === "ALL"
          ? directory.map((d) => d.providerId)
          : [filterTarget];

      const controller = new AbortController();
      searchAbortRef.current = controller;
      setSearchLoading(true);
      setSearchError(null);

      try {
        const settled = await Promise.allSettled(
          targets.map(async (pid) => {
            const res = await fetch(
              `/api/providers/streaming/${encodeURIComponent(pid)}/search?q=${encodeURIComponent(clean)}&page=1`,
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
            return json.data.map((item) => ({ providerId: pid, item }));
          })
        );

        if (controller.signal.aborted) return;

        const combined: Array<{
          providerId: StreamingProviderId;
          item: StreamingPostItem;
        }> = [];
        let fulfilledCount = 0;
        let lastErr = "Unable to search OTT platforms.";

        for (const r of settled) {
          if (r.status === "fulfilled") {
            fulfilledCount++;
            combined.push(...r.value);
          } else if (r.reason instanceof Error && r.reason.name !== "AbortError") {
            lastErr = r.reason.message;
          }
        }

        if (fulfilledCount === 0) {
          throw new Error(lastErr);
        }

        setSearchResults(combined);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setSearchError(
          err instanceof Error ? err.message : "Unable to search OTT platforms."
        );
        setSearchResults([]);
      } finally {
        if (!controller.signal.aborted) {
          setSearchLoading(false);
        }
      }
    },
    [directory]
  );

  // Debounced search inside OTT (triggers cleanly after >=2 chars without request spam)
  useEffect(() => {
    const clean = query.trim();
    if (clean.length < 2) {
      if (clean.length === 0) {
        setSearchResults(null);
        setSearchError(null);
      }
      return;
    }
    const timer = window.setTimeout(() => {
      void runSearch(clean, platformFilter);
    }, 320);
    return () => window.clearTimeout(timer);
  }, [query, platformFilter, runSearch]);

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  };

  const trendingSeeAllHref =
    platformFilter !== "ALL" &&
    sectionsMap[platformFilter]?.shelves[0]?.shelf.filter
      ? buildProviderBrowseHref(
          platformFilter,
          sectionsMap[platformFilter]!.shelves[0]!.shelf.filter
        )
      : buildProviderHref(activeShelfProvider);

  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-8 px-4 py-5 sm:py-7 md:px-8">
      {/* 1. Cinematic OTT Hub Hero matching Reference Image 1 */}
      <section
        aria-label="OTT Hub Showcase"
        className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#0E0E13] shadow-[var(--cv-shadow-card)]"
      >
        {/* Background Ambient Red/Dark Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 -top-20 h-72 w-72 rounded-full bg-cinema-red/20 blur-3xl"
        />

        {/* Desktop / Tablet Right Diagonal Split Art Panels */}
        <div
          aria-hidden="true"
          className="pointer-events-none hidden sm:grid sm:grid-cols-3 sm:absolute sm:inset-y-0 sm:right-0 sm:w-[58%] lg:w-[55%] overflow-hidden"
        >
          {directory.map((prov, idx) => {
            const theme = PROVIDER_THEMES[prov.providerId];
            const imgs = artworkByProvider[prov.providerId] ?? [];
            const heroArt =
              imgs.length > 0 ? imgs[heroSlideIdx % imgs.length] : undefined;
            return (
              <div
                key={`hero-slice-${prov.providerId}`}
                className={cn(
                  "relative h-full overflow-hidden border-l border-white/15 -skew-x-[10deg] origin-bottom",
                  idx === 0 && "-ml-6",
                  theme.gradientClass
                )}
              >
                {heroArt && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={heroArt}
                    alt=""
                    className="h-full w-[130%] max-w-none -translate-x-[10%] skew-x-[10deg] object-cover object-[50%_20%] opacity-80 transition-opacity duration-700"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B0B0D] via-[#0B0B0D]/25 to-transparent" />
                <div className="absolute inset-x-0 bottom-5 flex justify-center skew-x-[10deg]">
                  <OttBrandLogo
                    providerId={prov.providerId}
                    variant={prov.providerId === "NetflixMirror" ? "emblem" : "wordmark"}
                    className={
                      prov.providerId === "NetflixMirror"
                        ? "h-7 w-7 drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]"
                        : "drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]"
                    }
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Left Dark Readability Scrim */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0B0B0D] via-[#0B0B0D]/92 sm:via-[#0B0B0D]/75 to-transparent"
        />

        {/* Hero Copy & CTA */}
        <div className="relative z-10 flex flex-col justify-between gap-6 p-5 sm:p-8 lg:p-10 sm:min-h-[290px] sm:max-w-[54%]">
          <div className="space-y-3">
            <span className="inline-flex items-center rounded-full border border-cinema-red/40 bg-cinema-red/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-warm-white">
              OTT Hub
            </span>

            <h1 className="font-display text-2xl font-bold leading-[1.08] tracking-tight text-warm-white sm:text-4xl lg:text-[42px]">
              All Your
              <br />
              OTT in One Place
            </h1>

            <p className="max-w-md text-xs leading-relaxed text-muted sm:text-sm">
              Browse and explore content from Netflix, Disney+, Prime Video and
              more — only on ChinnuVerse.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => scrollToSection("choose-platform")}
              className="inline-flex h-10 sm:h-11 items-center gap-2 rounded-full bg-cinema-red px-5 text-xs sm:text-sm font-semibold text-white shadow-[var(--cv-shadow-red-glow)] transition-all hover:bg-cinema-red-hover active:scale-[0.98] cursor-pointer"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>Explore OTT</span>
            </button>
          </div>
        </div>

        {/* Mobile Stack Artwork Strip (<sm) so 320px-430px sees balanced art without cramped text columns */}
        <div className="relative z-10 grid grid-cols-3 gap-1.5 px-4 pb-4 sm:hidden">
          {directory.map((prov) => {
            const theme = PROVIDER_THEMES[prov.providerId];
            const imgs = artworkByProvider[prov.providerId] ?? [];
            const heroArt =
              imgs.length > 0 ? imgs[heroSlideIdx % imgs.length] : undefined;
            return (
              <Link
                key={`hero-mob-${prov.providerId}`}
                href={buildProviderHref(prov.providerId)}
                className={cn(
                  "relative h-20 overflow-hidden rounded-xl border border-white/12",
                  theme.gradientClass
                )}
              >
                {heroArt && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={heroArt}
                    alt=""
                    className="h-full w-full object-cover object-top opacity-75"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />
                <div className="absolute inset-x-0 bottom-1.5 flex justify-center px-1">
                  <OttBrandLogo
                    providerId={prov.providerId}
                    variant="badge"
                    className={
                      prov.providerId === "NetflixMirror" ? "h-4 w-4" : "scale-90"
                    }
                  />
                </div>
              </Link>
            );
          })}
        </div>

        {/* Genuine Multi-Slide Indicators (only shown when > 1 real slides exist) */}
        {heroSlideCount > 1 && (
          <div className="relative z-10 flex items-center justify-center gap-1.5 pb-3.5">
            {Array.from({ length: heroSlideCount }).map((_, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`Show showcase slide ${idx + 1}`}
                aria-pressed={heroSlideIdx === idx}
                onClick={() => setHeroSlideIdx(idx)}
                className={cn(
                  "h-1.5 rounded-full transition-all cursor-pointer",
                  heroSlideIdx === idx
                    ? "w-6 bg-cinema-red shadow-[0_0_8px_rgba(201,29,46,0.7)]"
                    : "w-1.5 bg-white/25 hover:bg-white/45"
                )}
              />
            ))}
          </div>
        )}
      </section>

      {/* 2. Choose a Platform (Netflix, Disney+, Prime Video) */}
      <section
        id="choose-platform"
        aria-label="Choose a Platform"
        className="space-y-4"
      >
        <SectionHeading
          title="Choose a Platform"
          actionLabel="View All OTT"
          onActionClick={() => scrollToSection("ott-catalogue-shelves")}
        />

        <div className="grid grid-cols-1 gap-3.5 min-[560px]:grid-cols-3">
          {directory.map((prov) => {
            const theme = PROVIDER_THEMES[prov.providerId];
            const cardArt = artworkByProvider[prov.providerId]?.[0];
            return (
              <Link
                key={prov.providerId}
                href={buildProviderHref(prov.providerId)}
                className={cn(
                  "group relative flex min-h-[124px] sm:min-h-[146px] flex-col justify-between overflow-hidden rounded-2xl border p-4 sm:p-5 transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cinema-red",
                  theme.borderClass,
                  theme.gradientClass,
                  theme.glowStyle
                )}
              >
                {cardArt && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={cardArt}
                    alt=""
                    aria-hidden="true"
                    loading="lazy"
                    className="pointer-events-none absolute right-0 top-0 h-full w-3/5 object-cover object-top opacity-45 mix-blend-lighten transition-transform duration-500 group-hover:scale-105"
                  />
                )}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0E0E13] via-[#0E0E13]/85 to-transparent"
                />

                <div className="relative z-10">
                  <OttBrandLogo
                    providerId={prov.providerId}
                    variant={
                      prov.providerId === "NetflixMirror" ? "emblem" : "wordmark"
                    }
                    className={
                      prov.providerId === "NetflixMirror" ? "h-8 w-8" : "h-7"
                    }
                  />
                </div>

                <div className="relative z-10 mt-4 flex items-end justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-display text-base sm:text-lg font-bold text-white">
                      {prov.displayName}
                    </h3>
                    <p className="line-clamp-1 text-xs text-warm-white/75">
                      {theme.tagline}
                    </p>
                  </div>
                  <span
                    aria-hidden="true"
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white transition-all group-hover:translate-x-0.5 group-hover:border-white/30 group-hover:bg-white/20"
                  >
                    <ArrowRight className="h-4 w-4" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* 3. Resume Streaming (real saved playback progress only) */}
      {progressItems.length > 0 && (
        <section aria-label="Resume Streaming" className="space-y-3.5">
          <SectionHeading
            title="Resume Streaming"
            actionHref="/continue-watching"
            actionLabel="View All"
          />

          <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
            {progressItems.map((entry) => {
              const pct =
                entry.durationSeconds > 0
                  ? Math.min(
                      100,
                      Math.max(
                        4,
                        Math.round(
                          (entry.positionSeconds / entry.durationSeconds) * 100
                        )
                      )
                    )
                  : 0;
              const remaining =
                entry.durationSeconds > entry.positionSeconds
                  ? formatRemainingDuration(
                      entry.durationSeconds - entry.positionSeconds
                    )
                  : "";
              const watchHref = buildProviderWatchHref({
                providerId: entry.providerId,
                link: entry.episodeLink,
                titleLink: entry.titleLink,
                type: entry.mediaType,
                title: entry.title,
                episodeLabel: entry.episodeLabel,
                seasonIndex: entry.seasonIndex,
                episodeIndex: entry.episodeIndex,
                image: entry.image,
              });
              const metaLine = [
                entry.episodeLabel || (entry.mediaType === "series" ? "Series" : "Movie"),
                remaining || null,
              ]
                .filter(Boolean)
                .join(" · ");

              return (
                <div
                  key={entry.key}
                  className="group relative flex w-[278px] sm:w-[310px] shrink-0 items-center gap-3 rounded-2xl border border-white/10 bg-[#141419] p-2.5 transition-colors hover:border-cinema-red/50"
                >
                  <Link
                    href={watchHref}
                    className="relative h-16 w-24 shrink-0 overflow-hidden rounded-xl bg-midnight"
                  >
                    {entry.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={entry.image}
                        alt={entry.title}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-charcoal text-xs text-muted">
                        {entry.title.slice(0, 2)}
                      </div>
                    )}
                    <div className="absolute inset-0 flex items-center justify-center bg-black/35">
                      <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/30 bg-black/65 text-white transition-transform group-hover:scale-105">
                        <Play className="h-3.5 w-3.5 fill-current" />
                      </span>
                    </div>
                  </Link>

                  <Link
                    href={watchHref}
                    className="min-w-0 flex-1 space-y-1.5 py-0.5"
                  >
                    <p className="truncate text-xs sm:text-sm font-semibold text-warm-white">
                      {entry.title}
                    </p>
                    <p className="truncate text-[11px] text-muted">{metaLine}</p>
                    <div className="h-1 w-full overflow-hidden rounded-full bg-white/12">
                      <div
                        className="h-full rounded-full bg-cinema-red"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </Link>

                  <div className="relative self-start">
                    <button
                      type="button"
                      aria-label={`Options for ${entry.title}`}
                      aria-expanded={openMenuKey === entry.key}
                      onClick={() =>
                        setOpenMenuKey((prev) =>
                          prev === entry.key ? null : entry.key
                        )
                      }
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-white/10 hover:text-warm-white cursor-pointer"
                    >
                      <MoreVertical className="h-4 w-4" />
                    </button>

                    {openMenuKey === entry.key && (
                      <div className="absolute right-0 top-8 z-20 w-36 rounded-xl border border-border-strong bg-charcoal-elevated p-1 shadow-xl">
                        <Link
                          href={buildProviderTitleHref(
                            entry.providerId,
                            entry.titleLink
                          )}
                          onClick={() => setOpenMenuKey(null)}
                          className="block rounded-lg px-2.5 py-1.5 text-xs text-warm-white hover:bg-white/10"
                        >
                          Title Details
                        </Link>
                        <button
                          type="button"
                          onClick={() => {
                            removeStreamingProgress(entry.key);
                            setProgressItems((prev) =>
                              prev.filter((p) => p.key !== entry.key)
                            );
                            setOpenMenuKey(null);
                          }}
                          className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-xs text-error hover:bg-error/15 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Remove
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Saved Titles Strip when present */}
      {savedTitles.length > 0 && (
        <section aria-label="Saved OTT Titles" className="space-y-3">
          <SectionHeading title="Saved on OTT" />
          <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
            {savedTitles.map((saved) => (
              <Link
                key={saved.id}
                href={buildProviderTitleHref(saved.providerId, saved.link)}
                className="group w-28 sm:w-32 shrink-0"
              >
                <div className="relative aspect-[2/3] overflow-hidden rounded-xl border border-white/10 bg-[#151519]">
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
                      <Bookmark className="mr-1 h-3.5 w-3.5" />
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
        </section>
      )}

      {/* 4. Search inside OTT */}
      <section aria-label="Search OTT platforms" className="space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch(query, platformFilter);
          }}
          className="flex items-center gap-2 sm:gap-3"
        >
          <div className="relative flex h-11 sm:h-12 min-w-0 flex-1 items-center rounded-full border border-cinema-red/35 bg-[#121216] px-3.5 sm:px-4 transition-colors focus-within:border-cinema-red shadow-[0_0_20px_-10px_rgba(201,29,46,0.45)]">
            <Search className="h-4 w-4 shrink-0 text-muted" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                platformFilter === "ALL"
                  ? "Search inside Netflix, Disney+, Prime Video..."
                  : `Search inside ${
                      directory.find((d) => d.providerId === platformFilter)
                        ?.displayName || "OTT"
                    }...`
              }
              aria-label="Search inside OTT platforms"
              className="h-full min-w-0 w-0 flex-1 bg-transparent px-2.5 text-xs sm:text-sm text-warm-white placeholder:text-muted-2 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear OTT search"
                onClick={() => {
                  searchAbortRef.current?.abort();
                  setQuery("");
                  setSearchResults(null);
                  setSearchError(null);
                }}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted hover:text-warm-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={searchLoading}
            className="inline-flex h-11 sm:h-12 shrink-0 items-center justify-center rounded-full bg-cinema-red px-5 sm:px-7 text-xs sm:text-sm font-semibold text-white shadow-[var(--cv-shadow-red-glow)] transition-all hover:bg-cinema-red-hover disabled:opacity-60 cursor-pointer"
          >
            {searchLoading ? "Searching..." : "Search"}
          </button>
        </form>

        {searchError && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gold/30 bg-gold/10 p-3.5 text-sm text-gold">
            <span>{searchError}</span>
            <button
              type="button"
              onClick={() => void runSearch(query, platformFilter)}
              className="rounded-full border border-gold/40 px-3 py-1 text-xs font-medium cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {searchResults !== null && !searchError && (
          <div className="space-y-3 rounded-2xl border border-white/10 bg-[#121216] p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-semibold text-warm-white">
                {searchResults.length > 0
                  ? `OTT results for "${query.trim()}"`
                  : `No OTT matches for "${query.trim()}"`}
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
                {searchResults.map(({ providerId, item }) => (
                  <StreamingPosterCard
                    key={`search:${providerId}:${item.link}`}
                    providerId={providerId}
                    item={item}
                    defaultAspect="poster"
                    showProviderBadge
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 5. Browse by Platform Filters */}
      <section aria-label="Browse by Platform" className="space-y-3.5">
        <SectionHeading title="Browse by Platform" />

        <div
          role="tablist"
          aria-label="Filter OTT content by platform"
          className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={platformFilter === "ALL"}
            onClick={() => handleSelectFilter("ALL")}
            className={cn(
              "inline-flex h-10 shrink-0 items-center gap-2 rounded-full border px-4 text-xs sm:text-sm font-semibold transition-all cursor-pointer",
              platformFilter === "ALL"
                ? "border-cinema-red bg-cinema-red text-white shadow-[var(--cv-shadow-red-glow)]"
                : "border-white/12 bg-[#16161B] text-warm-white/85 hover:border-white/25"
            )}
          >
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
            <span>All</span>
          </button>

          {directory.map((prov) => {
            const isSelected = platformFilter === prov.providerId;
            const theme = PROVIDER_THEMES[prov.providerId];
            return (
              <button
                key={`filter-${prov.providerId}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => handleSelectFilter(prov.providerId)}
                className={cn(
                  "inline-flex h-10 shrink-0 items-center gap-2 rounded-full border px-4 text-xs sm:text-sm font-semibold transition-all cursor-pointer",
                  isSelected
                    ? `bg-cinema-red text-white ${theme.chipBorderActive} shadow-[var(--cv-shadow-red-glow)]`
                    : "border-white/12 bg-[#16161B] text-warm-white/85 hover:border-white/25"
                )}
              >
                <OttBrandLogo
                  providerId={prov.providerId}
                  variant="badge"
                  className={
                    prov.providerId === "NetflixMirror" ? "h-3.5 w-3.5" : ""
                  }
                />
                {prov.providerId === "NetflixMirror" && (
                  <span>{prov.displayName}</span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* 6. Trending on OTT Poster Shelf */}
      <section
        id="ott-trending"
        aria-label="Trending on OTT"
        className="space-y-4"
      >
        <SectionHeading
          title="Trending on OTT"
          actionHref={trendingSeeAllHref}
          actionLabel="View All"
        />

        {trendingFeed.length === 0 ? (
          <div className="flex gap-3 overflow-hidden">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="w-[34%] sm:w-[22%] md:w-[17%] shrink-0 aspect-[2/3] animate-pulse rounded-xl bg-white/[0.06]"
              />
            ))}
          </div>
        ) : (
          <div className="no-scrollbar flex gap-3 overflow-x-auto snap-x snap-mandatory pb-2">
            {trendingFeed.map(({ providerId, item }, idx) => (
              <StreamingPosterCard
                key={`trending-${providerId}-${item.link}-${idx}`}
                providerId={providerId}
                item={item}
                defaultAspect="poster"
                showProviderBadge
                className="w-[36%] sm:w-[23%] md:w-[18%] lg:w-[15.5%]"
              />
            ))}
          </div>
        )}
      </section>

      {/* 7. Full Platform Shelves for Independent Exploration */}
      <section
        id="ott-catalogue-shelves"
        aria-label={`${activeMeta?.displayName || "OTT"} catalogue`}
        className="space-y-6 border-t border-white/10 pt-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionHeading
            title={`${activeMeta?.displayName ?? "OTT"} Catalogue`}
            actionHref={buildProviderHref(activeShelfProvider)}
            actionLabel={`Open ${activeMeta?.displayName ?? "OTT"}`}
          />
        </div>

        {loadingProviders[activeShelfProvider] && !activeSection ? (
          <div className="space-y-4">
            {Array.from({ length: 2 }).map((_, i) => (
              <div
                key={i}
                className="h-44 animate-pulse rounded-2xl bg-white/[0.04]"
              />
            ))}
          </div>
        ) : activeSection?.error ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#151519] p-5">
            <div className="flex items-center gap-2.5 text-sm text-warm-white/85">
              <AlertTriangle className="h-5 w-5 shrink-0 text-gold" />
              <span>{activeSection.error}</span>
            </div>
            <button
              type="button"
              onClick={() =>
                void loadSingleProviderPreview(activeShelfProvider, true)
              }
              className="inline-flex items-center gap-1.5 rounded-full bg-cinema-red px-4 py-2 text-xs font-semibold text-white cursor-pointer"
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
          <div className="space-y-7">
            {activeSection.shelves.map((entry) => (
              <StreamingShelfRow
                key={`${activeShelfProvider}-${entry.shelf.filter}`}
                providerId={activeShelfProvider}
                title={entry.shelf.title}
                filter={entry.shelf.filter}
                items={entry.items}
                loading={Boolean(entry.deferred)}
                cardAspect={activeMeta?.cardAspect}
                error={entry.error}
                onRetry={() =>
                  void loadSingleProviderPreview(activeShelfProvider, true)
                }
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
