"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Clock, Loader2, Search, Sparkles, Trash2, X } from "lucide-react";
import { PosterCard, getTitleDetailHref } from "@/components/cinema/PosterCard";
import { GenreChip } from "@/components/cinema/GenreChip";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { PosterCardSkeleton } from "@/components/ui/Skeleton";
import { EmptyState, ErrorState } from "@/components/ui/StateViews";
import { useGuestLibrary } from "@/components/providers/GuestLibraryProvider";
import type { MovieCard } from "@/types/media";
import type { SearchResultPage, SearchSuggestionItem } from "@/types/provider";

export type SearchSubjectFilter = "ALL" | "MOVIES" | "TV_SERIES";

export interface SearchCatalogClientProps {
  initialQuery: string;
  initialType: SearchSubjectFilter;
  initialResults: SearchResultPage | null;
  initialError?: string | null;
  popularSearches: string[];
}

export function SearchCatalogClient({
  initialQuery,
  initialType,
  initialResults,
  initialError = null,
  popularSearches,
}: SearchCatalogClientProps) {
  const router = useRouter();
  const { recentSearches, addRecentSearch, clearRecentSearches } =
    useGuestLibrary();

  const [inputValue, setInputValue] = useState(initialQuery);
  const [activeQuery, setActiveQuery] = useState(initialQuery);
  const [subjectType, setSubjectType] = useState<SearchSubjectFilter>(initialType);
  const [selectedGenre, setSelectedGenre] = useState<string>("All");
  const [items, setItems] = useState<MovieCard[]>(initialResults?.items ?? []);
  const [page, setPage] = useState(initialResults?.page ?? 1);
  const [hasMore, setHasMore] = useState(initialResults?.hasMore ?? false);
  const [totalCount, setTotalCount] = useState(initialResults?.totalCount ?? 0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  // Live suggestions state
  const [suggestions, setSuggestions] = useState<SearchSuggestionItem[]>([]);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(-1);

  const searchAbortRef = useRef<AbortController | null>(null);
  const skipFirstEffectRef = useRef(true);

  const runSearch = async (
    q: string,
    type: SearchSubjectFilter,
    targetPage = 1,
    append = false
  ) => {
    const trimmed = q.trim();
    if (!trimmed) {
      setItems([]);
      setTotalCount(0);
      setHasMore(false);
      setError(null);
      setActiveQuery("");
      return;
    }

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
      setSelectedGenre("All");
    }
    setError(null);

    try {
      const params = new URLSearchParams({
        q: trimmed,
        type,
        page: String(targetPage),
        perPage: "18",
      });
      const res = await fetch(`/api/catalog/search?${params.toString()}`, {
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`Search failed (HTTP ${res.status})`);
      }
      const data = (await res.json()) as SearchResultPage;
      if (controller.signal.aborted) return;

      setActiveQuery(trimmed);
      setPage(data.page);
      setHasMore(data.hasMore);
      setTotalCount(data.totalCount);
      setItems((prev) => {
        if (!append) return data.items;
        const seen = new Set(prev.map((i) => i.id));
        const next = [...prev];
        for (const row of data.items) {
          if (!seen.has(row.id)) {
            seen.add(row.id);
            next.push(row);
          }
        }
        return next;
      });
      addRecentSearch(trimmed);
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(
        err instanceof Error
          ? err.message
          : "Unable to complete search right now."
      );
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  };

  // Debounced search whenever inputValue or subjectType changes
  useEffect(() => {
    if (skipFirstEffectRef.current) {
      skipFirstEffectRef.current = false;
      return;
    }

    const trimmed = inputValue.trim();
    const urlParams = new URLSearchParams();
    if (trimmed) urlParams.set("q", trimmed);
    if (subjectType !== "ALL") urlParams.set("type", subjectType);
    const qs = urlParams.toString();
    router.replace(qs ? `/search?${qs}` : "/search", { scroll: false });

    if (!trimmed) {
      setItems([]);
      setActiveQuery("");
      setTotalCount(0);
      setHasMore(false);
      setError(null);
      return;
    }

    const timer = setTimeout(() => {
      void runSearch(trimmed, subjectType, 1, false);
    }, 300);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inputValue, subjectType]);

  // Debounced suggestions while typing
  useEffect(() => {
    const trimmed = inputValue.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/catalog/suggestions?q=${encodeURIComponent(trimmed)}&perPage=8`,
          { signal: controller.signal }
        );
        if (!res.ok) return;
        const data = (await res.json()) as { items?: SearchSuggestionItem[] };
        if (!controller.signal.aborted) {
          setSuggestions(Array.isArray(data.items) ? data.items : []);
        }
      } catch {
        // Ignore aborted suggestion calls
      }
    }, 240);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [inputValue]);

  const availableGenres = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      for (const g of item.genres) {
        if (g.toLowerCase() !== "adult") set.add(g);
      }
    }
    return ["All", ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [items]);

  const visibleItems = useMemo(() => {
    if (selectedGenre === "All") return items;
    return items.filter((item) =>
      item.genres.some((g) => g.toLowerCase() === selectedGenre.toLowerCase())
    );
  }, [items, selectedGenre]);

  return (
    <div className="mx-auto w-full max-w-[1400px] min-w-0 space-y-6 sm:space-y-8 px-4 py-6 sm:py-7 md:px-8 md:py-10">
      {/* Search Header */}
      <section className="min-w-0 space-y-4">
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="mt-1.5 h-7 w-1.5 shrink-0 rounded-full bg-cinema-red"
          />
          <div className="min-w-0 space-y-1.5">
            <h1 className="text-2xl sm:text-3xl font-bold text-warm-white md:text-4xl">
              Search Catalog
            </h1>
            <p className="text-sm text-muted">
              Instant suggestions and filtered results across movies and TV series.
            </p>
          </div>
        </div>

        {/* Search Box + Live Dropdown */}
        <div className="relative w-full min-w-0 max-w-3xl">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSuggestionsOpen(false);
              if (
                activeSuggestionIdx >= 0 &&
                suggestions[activeSuggestionIdx]
              ) {
                const picked = suggestions[activeSuggestionIdx]!;
                if (picked.subject) {
                  router.push(getTitleDetailHref(picked.subject));
                } else {
                  setInputValue(picked.word);
                }
              } else {
                void runSearch(inputValue, subjectType, 1, false);
              }
            }}
            className="flex h-12 sm:h-13 w-full min-w-0 max-w-full items-center gap-2 sm:gap-3 overflow-hidden rounded-2xl border border-border-strong bg-charcoal pl-3 pr-1.5 sm:px-4 focus-within:border-cinema-red"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 sm:h-5 sm:w-5 shrink-0 animate-spin text-cinema-red" />
            ) : (
              <Search className="h-4 w-4 sm:h-5 sm:w-5 shrink-0 text-cinema-red" />
            )}
            <input
              type="search"
              value={inputValue}
              onFocus={() => setSuggestionsOpen(true)}
              onBlur={() => setTimeout(() => setSuggestionsOpen(false), 160)}
              onChange={(e) => {
                setInputValue(e.target.value);
                setSuggestionsOpen(true);
                setActiveSuggestionIdx(-1);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActiveSuggestionIdx((i) =>
                    Math.min(i + 1, suggestions.length - 1)
                  );
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActiveSuggestionIdx((i) => Math.max(i - 1, -1));
                } else if (e.key === "Escape") {
                  setSuggestionsOpen(false);
                }
              }}
              placeholder="Search titles (e.g. Inception, Titanic)..."
              aria-label="Search movies and TV shows"
              className="h-full min-w-0 w-0 flex-1 bg-transparent text-sm sm:text-base text-warm-white placeholder:text-muted-2 focus:outline-none"
            />
            {inputValue && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setInputValue("");
                  setSuggestions([]);
                  setSuggestionsOpen(false);
                }}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-charcoal-elevated hover:text-warm-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            <Button
              type="submit"
              variant="primary"
              size="sm"
              className="shrink-0 min-h-9 px-3.5 sm:px-4"
            >
              Search
            </Button>
          </form>

          {suggestionsOpen && suggestions.length > 0 && (
            <ul
              role="listbox"
              aria-label="Live search suggestions"
              className="absolute left-0 right-0 top-15 z-30 overflow-hidden rounded-xl border border-border-strong bg-charcoal-elevated shadow-2xl"
            >
              {suggestions.map((item, idx) => (
                <li
                  key={`${item.word}-${idx}`}
                  role="option"
                  aria-selected={idx === activeSuggestionIdx}
                >
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setSuggestionsOpen(false);
                      if (item.subject) {
                        router.push(getTitleDetailHref(item.subject));
                      } else {
                        setInputValue(item.word);
                      }
                    }}
                    className={`flex w-full items-center justify-between px-4 py-2.5 text-left text-sm transition-colors cursor-pointer ${
                      idx === activeSuggestionIdx
                        ? "bg-cinema-red/20 text-warm-white"
                        : "text-warm-white/90 hover:bg-charcoal"
                    }`}
                  >
                    <span className="truncate">{item.word}</span>
                    {item.subject && (
                      <Badge variant="outline">
                        {item.subject.mediaType === "series" ? "Series" : "Movie"}
                      </Badge>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Type Filter Chips */}
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { key: "ALL", label: "All Types" },
              { key: "MOVIES", label: "Movies" },
              { key: "TV_SERIES", label: "TV Series" },
            ] as const
          ).map((opt) => (
            <GenreChip
              key={opt.key}
              label={opt.label}
              active={subjectType === opt.key}
              onClick={() => setSubjectType(opt.key)}
            />
          ))}
        </div>
      </section>

      {/* Initial State when no query */}
      {!activeQuery && !loading && !inputValue.trim() && (
        <section className="grid min-w-0 gap-5 sm:gap-6 md:grid-cols-2">
          {recentSearches.length > 0 && (
            <div className="min-w-0 rounded-2xl border border-border bg-charcoal/80 p-4 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="inline-flex items-center gap-2 text-base font-semibold text-warm-white">
                  <Clock className="h-4 w-4 text-cinema-red" />
                  Recent Searches
                </h2>
                <button
                  type="button"
                  onClick={clearRecentSearches}
                  className="inline-flex items-center gap-1 text-xs text-muted hover:text-error cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {recentSearches.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => setInputValue(term)}
                    className="max-w-full truncate rounded-full border border-border bg-midnight px-3.5 py-1.5 text-xs text-warm-white/90 hover:border-cinema-red/60 cursor-pointer"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="min-w-0 rounded-2xl border border-border bg-charcoal/80 p-4 sm:p-6 space-y-4">
            <h2 className="inline-flex items-center gap-2 text-base font-semibold text-warm-white">
              <Sparkles className="h-4 w-4 text-gold" />
              Popular Searches
            </h2>
            <div className="flex flex-wrap gap-2">
              {(popularSearches.length > 0
                ? popularSearches
                : ["Inception", "Titanic", "Breaking Bad", "Interstellar"]
              ).map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => setInputValue(term)}
                  className="max-w-full truncate rounded-full border border-border bg-midnight px-3.5 py-1.5 text-xs text-muted hover:border-gold/50 hover:text-warm-white cursor-pointer"
                >
                  {term}
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Loading Skeleton Grid */}
      {loading && (
        <div
          aria-label="Loading search results"
          className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:gap-5 lg:grid-cols-5"
        >
          {Array.from({ length: 10 }).map((_, i) => (
            <PosterCardSkeleton key={i} />
          ))}
        </div>
      )}

      {/* Error State */}
      {!loading && error && (
        <ErrorState
          title="Could not search catalog"
          description={error}
          onRetry={() => void runSearch(inputValue || activeQuery, subjectType, 1, false)}
        />
      )}

      {/* Empty Results State */}
      {!loading && !error && activeQuery && visibleItems.length === 0 && (
        <EmptyState
          title={`No matches found for "${activeQuery}"`}
          description="Try another title, switch between Movies and TV Series, or clear your search filters."
          actionLabel="Clear Search"
          onAction={() => {
            setInputValue("");
            setSubjectType("ALL");
            setSelectedGenre("All");
          }}
        />
      )}

      {/* Results Grid */}
      {!loading && !error && visibleItems.length > 0 && (
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">
              Showing{" "}
              <span className="font-semibold text-warm-white">
                {visibleItems.length}
              </span>
              {totalCount > visibleItems.length
                ? ` of ${totalCount}`
                : ""}{" "}
              results for{" "}
              <span className="font-semibold text-gold">
                &ldquo;{activeQuery}&rdquo;
              </span>
            </p>

            {availableGenres.length > 2 && (
              <div className="flex flex-wrap gap-1.5">
                {availableGenres.slice(0, 7).map((genre) => (
                  <GenreChip
                    key={genre}
                    label={genre}
                    active={selectedGenre === genre}
                    onClick={() => setSelectedGenre(genre)}
                    className="min-h-8 px-3 py-1 text-[11px]"
                  />
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:gap-5 lg:grid-cols-5">
            {visibleItems.map((item) => (
              <PosterCard key={item.id} item={item} />
            ))}
          </div>

          {hasMore && selectedGenre === "All" && (
            <div className="flex justify-center pt-4">
              <Button
                variant="secondary"
                size="lg"
                loading={loadingMore}
                onClick={() =>
                  void runSearch(activeQuery, subjectType, page + 1, true)
                }
              >
                Load More Results
              </Button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
