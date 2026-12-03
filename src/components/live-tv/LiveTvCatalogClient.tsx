"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowUpDown,
  ChevronDown,
  LayoutGrid,
  Radio,
  RotateCw,
  Search,
  Tag,
  Tv,
  X,
} from "lucide-react";
import { LiveTvChannelLogo } from "@/components/live-tv/LiveTvChannelLogo";
import {
  applyLiveTvCatalogFilters,
  fetchAndNormalizeDirectV1Catalogue,
  getCachedBrowserV1Catalogue,
} from "@/lib/live-tv/catalog-normalizer";
import { buildLiveTvCatalogQuery } from "@/lib/live-tv/security";
import { cn } from "@/lib/utils";
import type { LiveTvApiVersion, LiveTvCataloguePayload } from "@/types/live-tv";

export interface LiveTvCatalogClientProps {
  initialVersion: LiveTvApiVersion;
  initialCategory: string;
  initialLanguage: string;
  initialTag?: string;
  initialQuery: string;
  initialCatalogue: LiveTvCataloguePayload | null;
  initialError?: string | null;
}

const PAGE_SIZE = 48;

export function LiveTvCatalogClient({
  initialVersion,
  initialCategory,
  initialLanguage,
  initialTag = "all",
  initialQuery,
  initialCatalogue,
  initialError = null,
}: LiveTvCatalogClientProps) {
  const router = useRouter();

  const [version, setVersion] = useState<LiveTvApiVersion>(initialVersion);
  const [catalogue, setCatalogue] = useState<LiveTvCataloguePayload | null>(() => {
    const cachedBrowser = initialVersion === "v1" ? getCachedBrowserV1Catalogue() : null;
    if (
      cachedBrowser &&
      cachedBrowser.channels.length > (initialCatalogue?.channels.length ?? 0)
    ) {
      return cachedBrowser;
    }
    return initialCatalogue;
  });
  const [loading, setLoading] = useState(
    !initialCatalogue &&
      !initialError &&
      !(initialVersion === "v1" && getCachedBrowserV1Catalogue())
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(initialError);
  const [showDiagnostics, setShowDiagnostics] = useState(false);

  const [selectedCategory, setSelectedCategory] = useState(initialCategory || "all");
  const [selectedLanguage, setSelectedLanguage] = useState(initialLanguage || "all");
  const [selectedTag, setSelectedTag] = useState(initialTag || "all");
  const [searchInput, setSearchInput] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery.trim());
  const [sortOrder, setSortOrder] = useState<"default" | "az" | "za">("default");
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);

  const abortRef = useRef<AbortController | null>(null);
  const browserSyncAbortRef = useRef<AbortController | null>(null);
  const catalogueRef = useRef<LiveTvCataloguePayload | null>(catalogue);
  catalogueRef.current = catalogue;
  const isFirstMountRef = useRef(true);
  const lastSyncedQueryRef = useRef(
    buildLiveTvCatalogQuery({
      version: initialVersion,
      category: initialCategory || "all",
      lang: initialLanguage || "all",
      tag: initialTag || "all",
      q: initialQuery.trim(),
    })
  );

  // Sync URL cleanly only when filters actually differ from current URL
  useEffect(() => {
    const qs = buildLiveTvCatalogQuery({
      version,
      category: selectedCategory,
      lang: selectedLanguage,
      tag: selectedTag,
      q: debouncedQuery,
    });
    if (qs !== lastSyncedQueryRef.current) {
      lastSyncedQueryRef.current = qs;
      router.replace(`/live-tv${qs}`, { scroll: false });
    }
  }, [
    debouncedQuery,
    router,
    selectedCategory,
    selectedLanguage,
    selectedTag,
    version,
  ]);

  // Debounce search query cleanly (280ms)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 280);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Reset pagination when filters change
  useEffect(() => {
    setVisibleLimit(PAGE_SIZE);
  }, [
    version,
    selectedCategory,
    selectedLanguage,
    selectedTag,
    debouncedQuery,
    sortOrder,
  ]);

  // Reconcile V1 catalogue via public CORS API directly from the user's region
  // so geo-filtered non-India server edges (e.g. Railway sin1) do not hide channels
  // that are legitimately available in the user's browser region.
  const reconcileDirectBrowserV1 = useCallback(async (needsFullFallback = false) => {
    browserSyncAbortRef.current?.abort();
    const controller = new AbortController();
    browserSyncAbortRef.current = controller;

    try {
      const direct = await fetchAndNormalizeDirectV1Catalogue(controller.signal).catch(
        () => null
      );
      if (controller.signal.aborted) return;

      if (direct && direct.channels.length > 0) {
        setCatalogue((prev) => {
          if (prev && prev.version !== "v1") return prev;
          if (prev && !prev.isPartial && direct.channels.length < prev.channels.length) {
            return prev;
          }
          return direct;
        });
        setErrorMessage(null);
        setLoading(false);
        return;
      }

      if (needsFullFallback) {
        const res = await fetch("/api/live-tv/channels?version=v1", {
          signal: controller.signal,
        });
        const body = (await res.json().catch(() => null)) as LiveTvCataloguePayload | null;
        if (!controller.signal.aborted && res.ok && body && Array.isArray(body.channels)) {
          setCatalogue(body);
          setErrorMessage(null);
          setLoading(false);
        }
      }
    } catch {
      // Keep existing server SSR/API catalogue intact if background sync fails
    }
  }, []);

  const fetchVersionCatalogue = useCallback(
    async (targetVersion: LiveTvApiVersion, queryText?: string) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setErrorMessage(null);

      try {
        const sp = new URLSearchParams({ version: targetVersion });
        if (targetVersion === "v2" && queryText) {
          sp.set("q", queryText);
        }

        const res = await fetch(`/api/live-tv/channels?${sp.toString()}`, {
          signal: controller.signal,
        });
        const body = (await res.json().catch(() => null)) as
          | (LiveTvCataloguePayload & { error?: string })
          | null;

        if (controller.signal.aborted) return;

        if (!res.ok || !body || !Array.isArray(body.channels)) {
          if (targetVersion === "v1") {
            const direct = await fetchAndNormalizeDirectV1Catalogue(controller.signal).catch(
              () => null
            );
            if (direct && !controller.signal.aborted) {
              setCatalogue(direct);
              setErrorMessage(null);
              return;
            }
          }
          setCatalogue(null);
          setErrorMessage(
            body?.error ||
              (targetVersion === "v2"
                ? "V2 Live TV catalogue is temporarily unavailable from upstream."
                : "Unable to load Live TV channels right now.")
          );
          return;
        }

        const cachedBrowser = targetVersion === "v1" ? getCachedBrowserV1Catalogue() : null;
        if (cachedBrowser && cachedBrowser.channels.length > body.channels.length) {
          setCatalogue(cachedBrowser);
        } else {
          setCatalogue(body);
        }
        setErrorMessage(null);

        if (targetVersion === "v1") {
          void reconcileDirectBrowserV1();
        }
      } catch {
        if (!controller.signal.aborted) {
          setCatalogue(null);
          setErrorMessage(
            targetVersion === "v2"
              ? "V2 Live TV catalogue failed to respond."
              : "Could not reach Live TV catalogue service."
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [reconcileDirectBrowserV1]
  );

  // Initial direct V1 reconciliation & version switching
  useEffect(() => {
    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      if (initialCatalogue && initialCatalogue.version === version) {
        if (version === "v1") {
          const timer = window.setTimeout(() => {
            void reconcileDirectBrowserV1(Boolean(initialCatalogue.isPartial));
          }, 120);
          return () => {
            window.clearTimeout(timer);
            browserSyncAbortRef.current?.abort();
          };
        }
        return () => browserSyncAbortRef.current?.abort();
      }
    }
    const current = catalogueRef.current;
    if (version === "v1" && current && current.version === "v1") {
      if (current.isPartial) {
        void reconcileDirectBrowserV1(true);
      }
      return () => browserSyncAbortRef.current?.abort();
    }
    void fetchVersionCatalogue(version, debouncedQuery);
    return () => {
      abortRef.current?.abort();
      browserSyncAbortRef.current?.abort();
    };
  }, [
    debouncedQuery,
    fetchVersionCatalogue,
    initialCatalogue,
    reconcileDirectBrowserV1,
    version,
  ]);

  const handleVersionChange = (nextVersion: LiveTvApiVersion) => {
    if (nextVersion === version) return;
    setSelectedCategory("all");
    setSelectedLanguage("all");
    setSelectedTag("all");
    setVersion(nextVersion);
  };

  const categories = useMemo(
    () => catalogue?.categories ?? [],
    [catalogue?.categories]
  );
  const languages = useMemo(
    () => catalogue?.languages ?? [],
    [catalogue?.languages]
  );

  const totalCatalogueCount =
    catalogue?.totalCount ?? catalogue?.channels.length ?? 0;

  const filteredChannels = useMemo(() => {
    if (!catalogue) return [];
    const result = applyLiveTvCatalogFilters(catalogue, {
      category: selectedCategory,
      lang: selectedLanguage,
      tag: selectedTag,
      q: debouncedQuery,
    }).channels;

    if (sortOrder === "az") {
      return [...result].sort((a, b) => a.name.localeCompare(b.name));
    }
    if (sortOrder === "za") {
      return [...result].sort((a, b) => b.name.localeCompare(a.name));
    }
    return result;
  }, [
    catalogue,
    debouncedQuery,
    selectedCategory,
    selectedLanguage,
    selectedTag,
    sortOrder,
  ]);

  const visibleChannels = useMemo(
    () => filteredChannels.slice(0, visibleLimit),
    [filteredChannels, visibleLimit]
  );
  const hasMore = visibleLimit < filteredChannels.length;

  const isFiltered =
    (selectedCategory && selectedCategory !== "all") ||
    (selectedLanguage && selectedLanguage !== "all") ||
    (selectedTag && selectedTag !== "all") ||
    Boolean(debouncedQuery);

  const returnFilterQuery = useMemo(
    () =>
      buildLiveTvCatalogQuery({
        version,
        category: selectedCategory,
        lang: selectedLanguage,
        tag: selectedTag,
        q: debouncedQuery,
      }),
    [
      debouncedQuery,
      selectedCategory,
      selectedLanguage,
      selectedTag,
      version,
    ]
  );

  const resetFilters = () => {
    setSelectedCategory("all");
    setSelectedLanguage("all");
    setSelectedTag("all");
    setSearchInput("");
    setDebouncedQuery("");
    setSortOrder("default");
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
      {/* Header Row matching concept UI */}
      <div className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3.5 sm:items-center">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-cinema-red/40 bg-cinema-red/15 text-cinema-red shadow-[0_0_24px_rgba(229,9,20,0.2)]">
            <Tv className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-warm-white">
                Live TV
              </h1>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-cinema-red px-2.5 py-0.5 text-[11px] font-bold tracking-wider text-white uppercase">
                <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                LIVE
              </span>
            </div>
            <p className="mt-1 text-xs sm:text-sm text-muted">
              Watch live channels from India and around the world
            </p>
          </div>
        </div>

        {/* Version Switcher V1 | V2 + Diagnostics Toggle */}
        <div className="flex flex-wrap items-center gap-2.5">
          {catalogue?.diagnostics && (
            <button
              type="button"
              onClick={() => setShowDiagnostics((v) => !v)}
              aria-expanded={showDiagnostics}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border-strong bg-charcoal px-3.5 text-xs font-medium text-muted transition hover:border-white/25 hover:text-warm-white cursor-pointer"
            >
              <Activity className="h-3.5 w-3.5 text-cinema-red" />
              <span>Sync Info</span>
            </button>
          )}

          <div
            role="group"
            aria-label="Live TV API catalogue version"
            className="inline-flex self-start rounded-full border border-border-strong bg-charcoal p-1 sm:self-auto"
          >
            {(["v1", "v2"] as const).map((ver) => {
              const active = version === ver;
              return (
                <button
                  key={ver}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleVersionChange(ver)}
                  className={cn(
                    "min-h-9 rounded-full px-5 text-xs font-bold tracking-wider uppercase transition cursor-pointer",
                    active
                      ? "bg-cinema-red text-white shadow-sm"
                      : "text-muted hover:text-warm-white"
                  )}
                >
                  {ver.toUpperCase()}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Collapsible Admin Sync Diagnostics Panel */}
      {showDiagnostics && catalogue?.diagnostics && (
        <div
          data-testid="live-tv-sync-diagnostics"
          className="mt-4 grid grid-cols-2 gap-3 rounded-2xl border border-border bg-charcoal/85 p-4 text-xs sm:grid-cols-4 lg:grid-cols-6"
        >
          <div>
            <p className="text-muted">Source</p>
            <p className="mt-0.5 font-mono font-semibold text-warm-white uppercase">
              {catalogue.diagnostics.source}
            </p>
          </div>
          <div>
            <p className="text-muted">Provider Count</p>
            <p className="mt-0.5 font-mono font-semibold text-warm-white">
              {catalogue.diagnostics.providerCount ?? "—"}
            </p>
          </div>
          <div>
            <p className="text-muted">Fetched / Unique</p>
            <p className="mt-0.5 font-mono font-semibold text-warm-white">
              {catalogue.diagnostics.fetchedCount} / {catalogue.diagnostics.uniqueIdCount}
            </p>
          </div>
          <div>
            <p className="text-muted">Rejected / Dupes</p>
            <p className="mt-0.5 font-mono font-semibold text-warm-white">
              {catalogue.diagnostics.rejectedCount} / {catalogue.diagnostics.duplicateIdCount}
            </p>
          </div>
          <div>
            <p className="text-muted">Last Sync</p>
            <p className="mt-0.5 font-mono text-[11px] text-warm-white truncate">
              {new Date(catalogue.diagnostics.lastSyncedAt).toLocaleTimeString()}
            </p>
          </div>
          <div>
            <p className="text-muted">Status</p>
            <p className="mt-0.5 truncate font-semibold text-warm-white">
              {catalogue.diagnostics.lastSyncError || "Healthy"}
            </p>
          </div>
        </div>
      )}

      {/* Main Split Layout: Desktop Category Sidebar + Main Catalogue */}
      <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:items-start">
        {/* Desktop Browse Categories Sidebar */}
        <aside
          aria-label="Browse Categories"
          className="hidden lg:block w-60 shrink-0 rounded-2xl border border-border bg-charcoal/70 p-3.5"
        >
          <p className="px-2.5 pb-2.5 text-[11px] font-bold tracking-widest text-muted uppercase">
            Browse Categories
          </p>
          <div className="max-h-[68vh] space-y-1 overflow-y-auto pr-1">
            <button
              type="button"
              onClick={() => setSelectedCategory("all")}
              className={cn(
                "flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold transition cursor-pointer",
                selectedCategory === "all"
                  ? "bg-cinema-red text-white shadow-sm"
                  : "text-warm-white/80 hover:bg-charcoal-elevated hover:text-warm-white"
              )}
            >
              <LayoutGrid className="h-4 w-4 shrink-0" />
              <span className="truncate">All Channels</span>
            </button>

            {categories.map((cat) => {
              const active = selectedCategory.toLowerCase() === cat.toLowerCase();
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium transition cursor-pointer",
                    active
                      ? "bg-cinema-red text-white shadow-sm"
                      : "text-muted hover:bg-charcoal-elevated hover:text-warm-white"
                  )}
                >
                  <Radio
                    className={cn(
                      "h-3.5 w-3.5 shrink-0",
                      active ? "text-white" : "text-cinema-red/70"
                    )}
                  />
                  <span className="truncate">{cat}</span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Main Content */}
        <div className="min-w-0 flex-1 space-y-5">
          {/* Search Bar */}
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search live channel, category, language, or tag..."
              aria-label="Search live channels"
              className="h-12 w-full rounded-2xl border border-border-strong bg-charcoal pr-11 pl-11 text-sm text-warm-white placeholder:text-muted/70 focus:border-cinema-red focus:outline-none"
            />
            {searchInput && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setSearchInput("");
                  setDebouncedQuery("");
                }}
                className="absolute top-1/2 right-3 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-muted hover:bg-white/10 hover:text-warm-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Mobile Horizontal Categories Strip */}
          {categories.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1 lg:hidden">
              <button
                type="button"
                onClick={() => setSelectedCategory("all")}
                className={cn(
                  "shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer",
                  selectedCategory === "all"
                    ? "border-cinema-red bg-cinema-red text-white"
                    : "border-border-strong bg-charcoal text-muted hover:text-warm-white"
                )}
              >
                All Categories
              </button>
              {categories.map((cat) => {
                const active = selectedCategory.toLowerCase() === cat.toLowerCase();
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={cn(
                      "shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer",
                      active
                        ? "border-cinema-red bg-cinema-red text-white"
                        : "border-border-strong bg-charcoal text-muted hover:text-warm-white"
                    )}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          )}

          {/* Language Chips Strip (from API languages list only) */}
          {languages.length > 0 && (
            <div
              role="group"
              aria-label="Filter by language"
              className="flex items-center gap-2 overflow-x-auto pb-1"
            >
              <button
                type="button"
                onClick={() => setSelectedLanguage("all")}
                className={cn(
                  "shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer",
                  selectedLanguage === "all"
                    ? "border-cinema-red bg-cinema-red text-white"
                    : "border-border-strong bg-charcoal text-muted hover:text-warm-white"
                )}
              >
                All
              </button>
              {languages.map((lang) => {
                const active = selectedLanguage.toLowerCase() === lang.toLowerCase();
                return (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setSelectedLanguage(lang)}
                    className={cn(
                      "shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition cursor-pointer",
                      active
                        ? "border-cinema-red bg-cinema-red text-white"
                        : "border-border-strong bg-charcoal text-warm-white/80 hover:border-white/25 hover:text-warm-white"
                    )}
                  >
                    {lang}
                  </button>
                );
              })}
            </div>
          )}

          {/* Active Tag Filter Pill if applied */}
          {selectedTag && selectedTag !== "all" && (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cinema-red/40 bg-cinema-red/15 px-3 py-1 text-xs font-semibold text-warm-white">
                <Tag className="h-3 w-3 text-cinema-red" />
                Tag: {selectedTag}
                <button
                  type="button"
                  aria-label="Clear tag filter"
                  onClick={() => setSelectedTag("all")}
                  className="ml-1 rounded-full p-0.5 hover:bg-white/15 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            </div>
          )}

          {/* Results Count + Clear Total vs Showing Readout + Sort Row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-display text-base sm:text-lg font-bold text-warm-white">
                {selectedCategory === "all" ? "All Live Channels" : selectedCategory}
              </h2>
              {!loading && !errorMessage && (
                <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-muted">
                  <span data-testid="live-tv-total-count">
                    {totalCatalogueCount.toLocaleString()} Channels
                  </span>
                  {(isFiltered || visibleChannels.length < filteredChannels.length) && (
                    <span
                      data-testid="live-tv-showing-count"
                      className="rounded-full border border-white/10 bg-charcoal px-2.5 py-0.5 text-[11px] text-warm-white/80"
                    >
                      Showing {visibleChannels.length.toLocaleString()} of{" "}
                      {isFiltered
                        ? `${filteredChannels.length.toLocaleString()} matching (${totalCatalogueCount.toLocaleString()} total)`
                        : `${totalCatalogueCount.toLocaleString()}`}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="relative">
              <ArrowUpDown className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
              <select
                aria-label="Sort channels"
                value={sortOrder}
                onChange={(e) =>
                  setSortOrder(e.target.value as "default" | "az" | "za")
                }
                className="h-9 appearance-none rounded-full border border-border-strong bg-charcoal pr-8 pl-8 text-xs font-medium text-warm-white focus:border-cinema-red focus:outline-none cursor-pointer"
              >
                <option value="default">Sort: Default</option>
                <option value="az">Sort: A – Z</option>
                <option value="za">Sort: Z – A</option>
              </select>
              <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            </div>
          </div>

          {/* Loading Skeleton State */}
          {loading ? (
            <div
              aria-label="Loading channels"
              className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-4"
            >
              {Array.from({ length: 12 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-44 animate-pulse rounded-2xl border border-border bg-charcoal"
                />
              ))}
            </div>
          ) : errorMessage ? (
            <div
              role="alert"
              className="flex flex-col items-center justify-center rounded-2xl border border-cinema-red/30 bg-charcoal/80 px-6 py-12 text-center"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-cinema-red/15 text-cinema-red">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <h3 className="mt-3 font-display text-lg font-semibold text-warm-white">
                {version === "v2"
                  ? "V2 Catalogue Temporarily Unavailable"
                  : "Unable to Load Live TV"}
              </h3>
              <p className="mt-1.5 max-w-md text-xs sm:text-sm text-muted">
                {errorMessage}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => void fetchVersionCatalogue(version, debouncedQuery)}
                  className="inline-flex min-h-10 items-center gap-2 rounded-full bg-cinema-red px-5 text-xs font-semibold text-white transition hover:bg-cinema-red-hover cursor-pointer"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  Retry
                </button>
                {version === "v2" && (
                  <button
                    type="button"
                    onClick={() => handleVersionChange("v1")}
                    className="inline-flex min-h-10 items-center gap-2 rounded-full border border-border-strong bg-midnight px-5 text-xs font-semibold text-warm-white transition hover:border-cinema-red cursor-pointer"
                  >
                    Switch to V1 Catalogue
                  </button>
                )}
              </div>
            </div>
          ) : filteredChannels.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-border bg-charcoal/60 px-6 py-12 text-center">
              <Tv className="h-10 w-10 text-muted" />
              <h3 className="mt-3 font-display text-base font-semibold text-warm-white">
                No matching live channels
              </h3>
              <p className="mt-1 text-xs sm:text-sm text-muted">
                Try adjusting your search query, category, language, or tag filter.
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="mt-4 inline-flex min-h-10 items-center rounded-full border border-border-strong bg-midnight px-5 text-xs font-semibold text-warm-white hover:border-cinema-red cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 xl:grid-cols-4">
                {visibleChannels.map((channel) => (
                  <div
                    key={channel.id}
                    className="cv-rail-contain group relative flex flex-col justify-between rounded-2xl border border-border bg-charcoal p-3.5 transition-colors hover:border-cinema-red/70 hover:bg-charcoal-elevated/90"
                  >
                    <Link
                      href={`/live-tv/${encodeURIComponent(channel.id)}${returnFilterQuery}`}
                      className="flex flex-1 flex-col justify-between"
                    >
                      {channel.hasLiveIndicator && (
                        <span className="absolute top-3 right-3 z-10 inline-flex items-center gap-1 rounded-md bg-cinema-red px-2 py-0.5 text-[10px] font-bold tracking-wider text-white uppercase shadow">
                          <span className="h-1.5 w-1.5 rounded-full bg-white" />
                          LIVE
                        </span>
                      )}

                      <LiveTvChannelLogo
                        name={channel.name}
                        logoUrl={channel.logoUrl}
                      />

                      <div className="mt-3 space-y-1.5">
                        <h3 className="line-clamp-1 font-display text-sm font-semibold text-warm-white group-hover:text-white">
                          {channel.name}
                        </h3>
                      </div>
                    </Link>

                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                      <span className="inline-flex items-center gap-1 truncate rounded-md border border-white/10 bg-midnight/80 px-2 py-0.5">
                        {channel.category}
                      </span>
                      <span className="truncate text-muted/80">
                        {channel.language}
                      </span>
                      {channel.tags
                        .filter(
                          (t) =>
                            t.toLowerCase() !== channel.category.toLowerCase() &&
                            t.toLowerCase() !== channel.language.toLowerCase()
                        )
                        .slice(0, 1)
                        .map((tagItem) => (
                          <button
                            key={tagItem}
                            type="button"
                            onClick={() => setSelectedTag(tagItem)}
                            className="truncate rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] text-warm-white/75 hover:border-cinema-red/60 hover:text-white cursor-pointer"
                          >
                            #{tagItem}
                          </button>
                        ))}
                    </div>
                  </div>
                ))}
              </div>

              {(hasMore || (catalogue?.isPartial && filteredChannels.length < (catalogue.filteredCount || 0))) && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setVisibleLimit((prev) => prev + PAGE_SIZE);
                      if (catalogue?.isPartial) {
                        void reconcileDirectBrowserV1(true);
                      }
                    }}
                    className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border-strong bg-charcoal px-6 text-xs sm:text-sm font-semibold text-warm-white transition hover:border-cinema-red hover:bg-charcoal-elevated cursor-pointer"
                  >
                    Load More Channels (
                    {Math.max(
                      0,
                      (catalogue?.isPartial
                        ? catalogue.filteredCount
                        : filteredChannels.length) - visibleChannels.length
                    ).toLocaleString()}{" "}
                    remaining)
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
