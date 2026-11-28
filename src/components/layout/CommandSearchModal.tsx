"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Clock,
  Film,
  Loader2,
  Search,
  Sparkles,
  Trash2,
  Tv,
  X,
} from "lucide-react";
import { useGuestLibrary } from "@/components/providers/GuestLibraryProvider";
import { getTitleDetailHref } from "@/components/cinema/PosterCard";
import { cn } from "@/lib/utils";
import type { SearchSuggestionItem } from "@/types/provider";

const FALLBACK_QUICK_PROMPTS = [
  "Inception",
  "Titanic",
  "Breaking Bad",
  "Stranger Things",
  "Interstellar",
  "Dark",
];

export interface CommandSearchModalProps {
  open: boolean;
  onClose: () => void;
}

interface PaletteOption {
  key: string;
  label: string;
  subtitle?: string;
  href: string;
  searchQuery?: string;
}

export function CommandSearchModal({ open, onClose }: CommandSearchModalProps) {
  const router = useRouter();
  const { recentSearches, addRecentSearch, clearRecentSearches } =
    useGuestLibrary();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const [liveSuggestions, setLiveSuggestions] = useState<SearchSuggestionItem[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setActiveIndex(-1);
      return;
    }
    const timer = setTimeout(() => inputRef.current?.focus(), 20);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  // Debounced live suggestions fetch (260ms) with abort on stale queries
  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setLiveSuggestions([]);
      setLoadingSuggestions(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoadingSuggestions(true);
      try {
        const res = await fetch(
          `/api/catalog/suggestions?q=${encodeURIComponent(trimmed)}&perPage=8`,
          { signal: controller.signal }
        );
        if (!res.ok) {
          setLiveSuggestions([]);
          return;
        }
        const data = (await res.json()) as { items?: SearchSuggestionItem[] };
        if (!controller.signal.aborted) {
          setLiveSuggestions(Array.isArray(data.items) ? data.items : []);
        }
      } catch {
        if (!controller.signal.aborted) {
          setLiveSuggestions([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadingSuggestions(false);
        }
      }
    }, 260);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  const options = useMemo<PaletteOption[]>(() => {
    const trimmed = query.trim();
    if (trimmed.length >= 2 && liveSuggestions.length > 0) {
      return liveSuggestions.map((item, idx) => ({
        key: `live-${idx}-${item.word}`,
        label: item.word,
        subtitle: item.subject
          ? `${item.subject.mediaType === "series" ? "Series" : "Movie"}${
              item.subject.year ? ` · ${item.subject.year}` : ""
            }`
          : undefined,
        href: item.subject
          ? getTitleDetailHref(item.subject)
          : `/search?q=${encodeURIComponent(item.word)}`,
        searchQuery: item.word,
      }));
    }

    const q = trimmed.toLowerCase();
    const pool = [...recentSearches, ...FALLBACK_QUICK_PROMPTS].filter(
      (item, idx, arr) =>
        arr.findIndex((x) => x.toLowerCase() === item.toLowerCase()) === idx
    );
    const matched = q
      ? pool.filter((item) => item.toLowerCase().includes(q))
      : pool;

    return matched.slice(0, 8).map((term) => ({
      key: `local-${term}`,
      label: term,
      href: `/search?q=${encodeURIComponent(term)}`,
      searchQuery: term,
    }));
  }, [query, liveSuggestions, recentSearches]);

  const navigateOption = (opt: PaletteOption) => {
    if (opt.searchQuery) {
      addRecentSearch(opt.searchQuery);
    }
    onClose();
    router.push(opt.href);
  };

  const submitSearch = (term: string) => {
    const cleaned = term.trim();
    if (!cleaned) return;
    addRecentSearch(cleaned);
    onClose();
    router.push(`/search?q=${encodeURIComponent(cleaned)}`);
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search ChinnuVerse"
      className="fixed inset-0 z-[65] flex items-start justify-center bg-midnight/85 backdrop-blur-md sm:pt-20"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full flex-col overflow-hidden bg-charcoal sm:h-auto sm:max-h-[78vh] sm:max-w-2xl sm:rounded-2xl sm:border sm:border-border-strong sm:shadow-2xl">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (activeIndex >= 0 && options[activeIndex]) {
              navigateOption(options[activeIndex]);
            } else {
              submitSearch(query);
            }
          }}
          className="flex h-16 items-center gap-3 border-b border-border bg-charcoal-elevated px-4"
        >
          {loadingSuggestions ? (
            <Loader2
              className="h-5 w-5 shrink-0 animate-spin text-cinema-red"
              aria-hidden="true"
            />
          ) : (
            <Search
              className="h-5 w-5 shrink-0 text-cinema-red"
              aria-hidden="true"
            />
          )}
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(-1);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIndex((i) => Math.min(i + 1, options.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIndex((i) => Math.max(i - 1, -1));
              }
            }}
            placeholder="Search movies, series, or titles..."
            aria-label="Search movies and TV series"
            className="h-full flex-1 bg-transparent text-base text-warm-white placeholder:text-muted-2 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search query"
              onClick={() => {
                setQuery("");
                setLiveSuggestions([]);
                inputRef.current?.focus();
              }}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-charcoal hover:text-warm-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            aria-label="Close search"
            onClick={onClose}
            className="inline-flex h-8 items-center rounded-lg border border-border px-2.5 text-xs font-medium text-muted hover:border-border-strong hover:text-warm-white cursor-pointer"
          >
            Esc
          </button>
        </form>

        <div className="flex-1 space-y-6 overflow-y-auto p-4 sm:p-5">
          {query.trim().length > 0 && (
            <button
              type="button"
              onClick={() => submitSearch(query)}
              className="flex w-full items-center justify-between rounded-xl border border-cinema-red/35 bg-cinema-red/10 px-4 py-3 text-left transition-colors hover:bg-cinema-red/20 cursor-pointer"
            >
              <span className="text-sm font-medium text-warm-white">
                Search catalog for{" "}
                <span className="font-semibold text-gold">
                  &ldquo;{query.trim()}&rdquo;
                </span>
              </span>
              <ArrowRight className="h-4 w-4 text-cinema-red" />
            </button>
          )}

          {recentSearches.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-2">
                  <Clock className="h-3.5 w-3.5" />
                  Recent Searches
                </span>
                <button
                  type="button"
                  onClick={clearRecentSearches}
                  className="inline-flex items-center gap-1 text-xs text-muted hover:text-error cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                  Clear
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {recentSearches.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => submitSearch(term)}
                    className="rounded-full border border-border bg-midnight px-3.5 py-1.5 text-xs font-medium text-warm-white/90 transition-colors hover:border-cinema-red/60 hover:text-gold cursor-pointer"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-2">
              <Sparkles className="h-3.5 w-3.5 text-gold" />
              {query.trim().length >= 2 ? "Suggestions" : "Popular Searches"}
            </span>
            <ul role="listbox" aria-label="Search suggestions" className="space-y-1">
              {options.map((opt, idx) => {
                const isSelected = idx === activeIndex;
                return (
                  <li key={opt.key} role="option" aria-selected={isSelected}>
                    <button
                      type="button"
                      onClick={() => navigateOption(opt)}
                      className={cn(
                        "flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-sm transition-colors cursor-pointer",
                        isSelected
                          ? "bg-cinema-red/20 text-warm-white ring-1 ring-cinema-red/50"
                          : "text-warm-white/90 hover:bg-charcoal-elevated"
                      )}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Search className="h-3.5 w-3.5 shrink-0 text-muted" />
                        <span className="truncate">{opt.label}</span>
                        {opt.subtitle && (
                          <span className="shrink-0 text-xs text-muted">
                            {opt.subtitle}
                          </span>
                        )}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="grid grid-cols-2 gap-2.5 border-t border-border pt-4">
            <button
              type="button"
              onClick={() => {
                onClose();
                router.push("/discover?type=movie");
              }}
              className="flex items-center gap-2.5 rounded-xl border border-border bg-midnight/80 px-3.5 py-2.5 text-xs font-medium text-warm-white transition-colors hover:border-cinema-red/50 cursor-pointer"
            >
              <Film className="h-4 w-4 text-cinema-red" />
              Browse Movies
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                router.push("/discover?type=series");
              }}
              className="flex items-center gap-2.5 rounded-xl border border-border bg-midnight/80 px-3.5 py-2.5 text-xs font-medium text-warm-white transition-colors hover:border-cinema-red/50 cursor-pointer"
            >
              <Tv className="h-4 w-4 text-gold" />
              Browse TV Series
            </button>
          </div>
        </div>

        <div className="hidden items-center justify-between border-t border-border bg-midnight/70 px-4 py-2.5 text-[11px] text-muted sm:flex">
          <span>↑ ↓ to move · Enter to open · Esc to close</span>
          <button
            type="button"
            onClick={() => {
              onClose();
              router.push("/search");
            }}
            className="text-warm-white hover:text-gold cursor-pointer"
          >
            Full search page →
          </button>
        </div>
      </div>
    </div>
  );
}
