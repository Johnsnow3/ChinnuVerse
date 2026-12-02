"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Loader2, Search, X } from "lucide-react";
import { getTitleDetailHref } from "@/components/cinema/PosterCard";
import type { SearchSuggestionItem } from "@/types/provider";

export function HomeSearchSpotlight({
  popularSearches,
}: {
  popularSearches: string[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<SearchSuggestionItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/catalog/suggestions?q=${encodeURIComponent(trimmed)}&perPage=6`,
          { signal: controller.signal }
        );
        if (!res.ok) return;
        const data = (await res.json()) as { items?: SearchSuggestionItem[] };
        if (!controller.signal.aborted) {
          setSuggestions(Array.isArray(data.items) ? data.items : []);
        }
      } catch {
        if (!controller.signal.aborted) setSuggestions([]);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 280);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  return (
    <section
      aria-label="Quick catalog search"
      className="relative overflow-x-clip rounded-2xl border border-border bg-charcoal/90 p-4 sm:p-5 md:p-7"
    >
      <div className="grid min-w-0 w-full gap-5 lg:grid-cols-[1.1fr_1fr] lg:items-center">
        <div className="min-w-0 space-y-1.5">
          <h2 className="text-lg font-semibold text-warm-white md:text-xl">
            Find your next watch in seconds
          </h2>
          <p className="text-xs text-muted md:text-sm">
            Search across movies and TV series, or pick from trending searches.
          </p>
        </div>

        <div className="relative min-w-0 w-full">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const q = query.trim();
              if (q) {
                router.push(`/search?q=${encodeURIComponent(q)}`);
              } else {
                router.push("/search");
              }
            }}
            className="flex h-12 w-full min-w-0 max-w-full items-center gap-2 overflow-hidden rounded-full border border-border-strong bg-midnight pl-3.5 pr-1.5 sm:px-4 focus-within:border-cinema-red"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-cinema-red" />
            ) : (
              <Search className="h-4 w-4 shrink-0 text-muted" />
            )}
            <input
              type="search"
              value={query}
              onFocus={() => setFocused(true)}
              onBlur={() => setTimeout(() => setFocused(false), 160)}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Try Inception, Titanic, Breaking Bad..."
              aria-label="Search titles from homepage"
              className="h-full min-w-0 w-0 flex-1 bg-transparent text-sm text-warm-white placeholder:text-muted-2 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setQuery("");
                  setSuggestions([]);
                }}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted hover:text-warm-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="submit"
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-cinema-red px-3.5 sm:px-4 text-xs font-semibold text-warm-white transition-colors hover:bg-cinema-red-hover cursor-pointer"
            >
              Search
            </button>
          </form>

          {focused && suggestions.length > 0 && (
            <ul
              role="listbox"
              aria-label="Homepage search suggestions"
              className="absolute left-0 right-0 top-14 z-30 overflow-hidden rounded-xl border border-border-strong bg-charcoal-elevated shadow-2xl"
            >
              {suggestions.map((item) => (
                <li key={item.word}>
                  <Link
                    href={
                      item.subject
                        ? getTitleDetailHref(item.subject)
                        : `/search?q=${encodeURIComponent(item.word)}`
                    }
                    className="flex items-center justify-between px-4 py-2.5 text-sm text-warm-white transition-colors hover:bg-charcoal"
                  >
                    <span className="truncate">{item.word}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {popularSearches.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border/70 pt-4">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-2">
            Popular:
          </span>
          {popularSearches.slice(0, 8).map((term) => (
            <Link
              key={term}
              href={`/search?q=${encodeURIComponent(term)}`}
              className="rounded-full border border-border bg-midnight/90 px-3 py-1 text-xs text-muted transition-colors hover:border-cinema-red/60 hover:text-warm-white"
            >
              {term}
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
