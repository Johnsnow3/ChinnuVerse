"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SlidersHorizontal, RotateCcw, Search } from "lucide-react";
import { PosterCard } from "@/components/cinema/PosterCard";
import { GenreChip } from "@/components/cinema/GenreChip";
import { Button, buttonVariants } from "@/components/ui/Button";
import { PosterCardSkeleton } from "@/components/ui/Skeleton";
import { EmptyState, ErrorState } from "@/components/ui/StateViews";
import type { MovieCard } from "@/types/media";

export type DiscoverView = "all" | "trending";
export type DiscoverType = "all" | "movie" | "series";
export type DiscoverSort = "featured" | "rating" | "newest" | "title";

export interface DiscoverFiltersState {
  view: DiscoverView;
  type: DiscoverType;
  genre: string;
  country: string;
  section: string;
  sort: DiscoverSort;
}

export interface DiscoverCatalogClientProps {
  initialFilters: DiscoverFiltersState;
  initialItems: MovieCard[];
  initialHasMore: boolean;
  availableGenres: string[];
  availableCountries: string[];
  sections: string[];
  initialError?: string | null;
}

export function DiscoverCatalogClient({
  initialFilters,
  initialItems,
  initialHasMore,
  availableGenres,
  availableCountries,
  sections,
  initialError = null,
}: DiscoverCatalogClientProps) {
  const router = useRouter();
  const [filters, setFilters] = useState<DiscoverFiltersState>(initialFilters);
  const [items, setItems] = useState<MovieCard[]>(initialItems);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  const [genreChoices, setGenreChoices] = useState<string[]>(availableGenres);
  const [countryChoices, setCountryChoices] = useState<string[]>(availableCountries);

  const abortRef = useRef<AbortController | null>(null);
  const firstRenderRef = useRef(true);

  const fetchDiscover = async (
    nextFilters: DiscoverFiltersState,
    targetPage = 0,
    append = false
  ) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      const qs = new URLSearchParams({
        view: nextFilters.view,
        type: nextFilters.type,
        sort: nextFilters.sort,
        page: String(targetPage),
      });
      if (nextFilters.genre) qs.set("genre", nextFilters.genre);
      if (nextFilters.country) qs.set("country", nextFilters.country);
      if (nextFilters.section) qs.set("section", nextFilters.section);

      const res = await fetch(`/api/catalog/discover?${qs.toString()}`, {
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`Catalog load failed (HTTP ${res.status})`);
      }

      const data = (await res.json()) as {
        items: MovieCard[];
        page: number;
        hasMore: boolean;
        availableGenres?: string[];
        availableCountries?: string[];
      };
      if (controller.signal.aborted) return;

      setPage(data.page);
      setHasMore(data.hasMore);
      if (data.availableGenres?.length) setGenreChoices(data.availableGenres);
      if (data.availableCountries?.length) setCountryChoices(data.availableCountries);

      setItems((prev) => {
        if (!append) return data.items;
        const seen = new Set(prev.map((x) => x.id));
        const merged = [...prev];
        for (const item of data.items) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            merged.push(item);
          }
        }
        return merged;
      });
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(
        err instanceof Error ? err.message : "Failed to load catalog items."
      );
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  };

  // Sync URL and reload whenever filters change after initial mount
  useEffect(() => {
    if (firstRenderRef.current) {
      firstRenderRef.current = false;
      return;
    }

    const urlQs = new URLSearchParams();
    if (filters.view !== "all") urlQs.set("view", filters.view);
    if (filters.type !== "all") urlQs.set("type", filters.type);
    if (filters.genre) urlQs.set("genre", filters.genre);
    if (filters.country) urlQs.set("country", filters.country);
    if (filters.section) urlQs.set("section", filters.section);
    if (filters.sort !== "featured") urlQs.set("sort", filters.sort);
    const queryStr = urlQs.toString();
    router.replace(queryStr ? `/discover?${queryStr}` : "/discover", {
      scroll: false,
    });

    void fetchDiscover(filters, 0, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters]);

  // Sync if user clicks top navbar links (?type=movie / ?type=series) while already on /discover
  useEffect(() => {
    setFilters(initialFilters);
    setItems(initialItems);
    setHasMore(initialHasMore);
    setPage(0);
    setError(initialError);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    initialFilters.view,
    initialFilters.type,
    initialFilters.genre,
    initialFilters.country,
    initialFilters.section,
    initialFilters.sort,
  ]);

  const hasActiveFilters =
    filters.view !== "all" ||
    filters.type !== "all" ||
    Boolean(filters.genre) ||
    Boolean(filters.country) ||
    Boolean(filters.section) ||
    filters.sort !== "featured";

  const resetFilters = () => {
    setFilters({
      view: "all",
      type: "all",
      genre: "",
      country: "",
      section: "",
      sort: "featured",
    });
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-8 px-4 py-7 md:px-8 md:py-10">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="mt-1.5 h-7 w-1.5 shrink-0 rounded-full bg-cinema-red"
          />
          <div className="space-y-1.5">
            <h1 className="text-3xl font-bold text-warm-white md:text-4xl">
              {filters.section
                ? filters.section
                : filters.view === "trending"
                ? "Trending Catalog"
                : filters.type === "movie"
                ? "Discover Movies"
                : filters.type === "series"
                ? "Discover TV Series"
                : "Discover Catalog"}
            </h1>
            <p className="text-sm text-muted">
              Filter curated homepage collections and live trending releases by type, genre, and country.
            </p>
          </div>
        </div>

        <Link
          href="/search"
          className={buttonVariants({ variant: "secondary", size: "md" })}
        >
          <Search className="h-4 w-4 text-cinema-red" />
          Search Full Archive
        </Link>
      </div>

      {/* Filter Toolbar */}
      <section
        aria-label="Catalog filters"
        className="space-y-5 rounded-2xl border border-border bg-charcoal/85 p-5 md:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-2 mr-1">
              <SlidersHorizontal className="h-3.5 w-3.5 text-cinema-red" />
              Feed:
            </span>
            <GenreChip
              label="All Catalog"
              active={filters.view === "all" && !filters.section}
              onClick={() =>
                setFilters((f) => ({ ...f, view: "all", section: "" }))
              }
            />
            <GenreChip
              label="Trending Now"
              active={filters.view === "trending"}
              onClick={() =>
                setFilters((f) => ({ ...f, view: "trending", section: "" }))
              }
            />
            <GenreChip
              label="Indian Movies"
              active={filters.section.toLowerCase() === "indian movies"}
              onClick={() =>
                setFilters((f) => ({
                  ...f,
                  view: "all",
                  section: "Indian Movies",
                }))
              }
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { key: "all", label: "All Types" },
                { key: "movie", label: "Movies" },
                { key: "series", label: "TV Series" },
              ] as const
            ).map((opt) => (
              <GenreChip
                key={opt.key}
                label={opt.label}
                active={filters.type === opt.key}
                onClick={() => setFilters((f) => ({ ...f, type: opt.key }))}
              />
            ))}
          </div>
        </div>

        <div className="grid gap-3 border-t border-border/70 pt-4 sm:grid-cols-3">
          {/* Curated Section */}
          <label className="space-y-1 text-xs text-muted">
            <span className="block font-medium text-warm-white/85">
              Curated Collection
            </span>
            <select
              aria-label="Filter by curated collection"
              value={filters.section}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  view: "all",
                  section: e.target.value,
                }))
              }
              className="h-10 w-full rounded-xl border border-border-strong bg-midnight px-3 text-sm text-warm-white focus:border-cinema-red focus:outline-none"
            >
              <option value="">All Collections</option>
              {sections.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>

          {/* Country */}
          <label className="space-y-1 text-xs text-muted">
            <span className="block font-medium text-warm-white/85">
              Country / Region
            </span>
            <select
              aria-label="Filter by country"
              value={filters.country}
              onChange={(e) =>
                setFilters((f) => ({ ...f, country: e.target.value }))
              }
              className="h-10 w-full rounded-xl border border-border-strong bg-midnight px-3 text-sm text-warm-white focus:border-cinema-red focus:outline-none"
            >
              <option value="">Any Country</option>
              {countryChoices.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          {/* Sort */}
          <label className="space-y-1 text-xs text-muted">
            <span className="block font-medium text-warm-white/85">
              Sort Order
            </span>
            <select
              aria-label="Sort catalog results"
              value={filters.sort}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  sort: e.target.value as DiscoverSort,
                }))
              }
              className="h-10 w-full rounded-xl border border-border-strong bg-midnight px-3 text-sm text-warm-white focus:border-cinema-red focus:outline-none"
            >
              <option value="featured">Featured Order</option>
              <option value="rating">Highest Rated</option>
              <option value="newest">Newest Release</option>
              <option value="title">Title (A–Z)</option>
            </select>
          </label>
        </div>

        {/* Genre Chips */}
        {genreChoices.length > 0 && (
          <div className="space-y-2 border-t border-border/70 pt-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-warm-white/85">
                Genres
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-cinema-red hover:underline cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  Clear all filters
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <GenreChip
                label="All Genres"
                active={!filters.genre}
                onClick={() => setFilters((f) => ({ ...f, genre: "" }))}
              />
              {genreChoices.slice(0, 18).map((g) => (
                <GenreChip
                  key={g}
                  label={g}
                  active={filters.genre.toLowerCase() === g.toLowerCase()}
                  onClick={() =>
                    setFilters((f) => ({
                      ...f,
                      genre: f.genre.toLowerCase() === g.toLowerCase() ? "" : g,
                    }))
                  }
                />
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Content Area */}
      {loading ? (
        <div
          aria-label="Loading catalog items"
          className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:gap-5 lg:grid-cols-5"
        >
          {Array.from({ length: 10 }).map((_, i) => (
            <PosterCardSkeleton key={i} />
          ))}
        </div>
      ) : error ? (
        <ErrorState
          title="Unable to load catalog"
          description={error}
          onRetry={() => void fetchDiscover(filters, 0, false)}
        />
      ) : items.length === 0 ? (
        <EmptyState
          title="No titles match your active filters"
          description="Try clearing a filter or searching the full MovieBox catalog directly."
          actionLabel="Clear Filters"
          onAction={resetFilters}
        />
      ) : (
        <section className="space-y-6">
          <div className="flex items-center justify-between text-sm text-muted">
            <span>
              Showing{" "}
              <strong className="text-warm-white">{items.length}</strong>{" "}
              {items.length === 1 ? "title" : "titles"}
            </span>
            {(filters.genre || filters.country) && (
              <Link
                href={`/search?q=${encodeURIComponent(
                  filters.genre || filters.country
                )}`}
                className="text-xs font-medium text-gold hover:underline"
              >
                Search full archive for &ldquo;{filters.genre || filters.country}&rdquo; →
              </Link>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:gap-5 lg:grid-cols-5">
            {items.map((item) => (
              <PosterCard key={item.id} item={item} />
            ))}
          </div>

          {hasMore && (
            <div className="flex justify-center pt-4">
              <Button
                variant="secondary"
                size="lg"
                loading={loadingMore}
                onClick={() => void fetchDiscover(filters, page + 1, true)}
              >
                {filters.section.toLowerCase() === "indian movies"
                  ? "Load More Indian Movies"
                  : "Load More Trending Titles"}
              </Button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
