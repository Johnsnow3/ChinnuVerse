"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ChevronLeft, RefreshCw, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  ChinnuApisProviderInfo,
  ChinnuApisProviderStatus,
  StreamingCatalogShelf,
  StreamingPostItem,
  StreamingProviderId,
} from "../types";
import { buildProviderHref } from "../utils/route-builders";
import { StreamingShelfRow } from "./StreamingShelfRow";
import { StreamingPosterCard } from "./StreamingPosterCard";

interface ProviderSummaryPill {
  providerId: StreamingProviderId;
  displayName: string;
}

interface StreamingProviderPageClientProps {
  providerId: StreamingProviderId;
  displayName: string;
  tagline: string;
  cardAspect: "poster" | "landscape";
  allProviders: ProviderSummaryPill[];
  providerInfo: ChinnuApisProviderInfo | null;
  providerStatus: ChinnuApisProviderStatus | null;
  initialShelves: Array<{
    shelf: StreamingCatalogShelf;
    items: StreamingPostItem[];
    error?: string | null;
    deferred?: boolean;
  }>;
  initialError?: string | null;
  initialQuery?: string;
}

export function StreamingProviderPageClient({
  providerId,
  displayName,
  tagline,
  cardAspect,
  allProviders,
  providerInfo,
  providerStatus,
  initialShelves,
  initialError = null,
  initialQuery = "",
}: StreamingProviderPageClientProps) {
  const [shelves, setShelves] = useState(initialShelves);
  const [pageError, setPageError] = useState<string | null>(initialError);
  const [reloading, setReloading] = useState(false);

  const [query, setQuery] = useState(initialQuery);
  const [searchResults, setSearchResults] = useState<StreamingPostItem[] | null>(
    null
  );
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const pending = shelves
      .filter((s) => s.deferred && s.items.length === 0 && !s.error)
      .map((s) => s.shelf);

    if (pending.length === 0) {
      return () => {
        abortRef.current?.abort();
      };
    }

    (async () => {
      const queue = [...pending];
      const worker = async () => {
        while (queue.length > 0 && !controller.signal.aborted) {
          const shelf = queue.shift();
          if (!shelf) break;
          try {
            const pRes = await fetch(
              `/api/providers/streaming/${encodeURIComponent(providerId)}/posts?filter=${encodeURIComponent(shelf.filter)}&page=1`,
              { signal: controller.signal, cache: "no-store" }
            );
            const pJson = (await pRes.json()) as {
              success?: boolean;
              data?: StreamingPostItem[];
              error?: { message?: string };
            };
            if (controller.signal.aborted) return;
            setShelves((prev) =>
              prev.map((entry) =>
                entry.shelf.filter === shelf.filter
                  ? pRes.ok && pJson.success && pJson.data
                    ? { shelf, items: pJson.data, deferred: false }
                    : {
                        shelf,
                        items: [],
                        deferred: false,
                        error: pJson.error?.message || "Shelf unavailable.",
                      }
                  : entry
              )
            );
          } catch (err) {
            if (err instanceof DOMException && err.name === "AbortError") return;
            setShelves((prev) =>
              prev.map((entry) =>
                entry.shelf.filter === shelf.filter
                  ? {
                      shelf,
                      items: [],
                      deferred: false,
                      error: "Unable to load shelf.",
                    }
                  : entry
              )
            );
          }
        }
      };
      await Promise.all([worker(), worker()]);
    })();

    return () => {
      controller.abort();
      abortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [providerId]);

  const executeSearch = async (rawQuery: string) => {
    abortRef.current?.abort();
    const clean = rawQuery.trim();
    if (!clean) {
      setSearchResults(null);
      setSearchError(null);
      setSearchLoading(false);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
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
        throw new Error(json.error?.message || "Provider search failed.");
      }
      setSearchResults(json.data);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setSearchError(
        err instanceof Error ? err.message : "Unable to search right now."
      );
      setSearchResults([]);
    } finally {
      setSearchLoading(false);
    }
  };

  useEffect(() => {
    if (initialQuery.trim()) {
      void executeSearch(initialQuery);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [providerId, initialQuery]);

  const retryCatalog = async () => {
    setReloading(true);
    setPageError(null);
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
          catJson.error?.message || `Unable to load ${displayName} catalog.`
        );
      }

      const loaded = await Promise.all(
        catJson.data.map(async (shelf) => {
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
                error: pJson.error?.message || "Shelf unavailable.",
              };
            }
            return { shelf, items: pJson.data };
          } catch {
            return { shelf, items: [], error: "Unable to load shelf." };
          }
        })
      );
      setShelves(loaded);
    } catch (err) {
      setPageError(
        err instanceof Error ? err.message : `Unable to load ${displayName}.`
      );
    } finally {
      setReloading(false);
    }
  };

  const statusLabel = (
    providerStatus?.status ||
    providerInfo?.status ||
    "untested"
  ).toLowerCase();

  return (
    <div className="mx-auto max-w-[1400px] space-y-7 px-4 py-6 sm:py-8 md:px-8">
      {/* Top Bar & Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/providers"
          className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-[#16161B] px-3.5 py-1.5 text-xs font-medium text-warm-white hover:border-[#E8C4CC]/60"
        >
          <ChevronLeft className="h-4 w-4" />
          All Streaming Partners
        </Link>

        <div className="flex flex-wrap items-center gap-1.5">
          {allProviders.map((p) => {
            const active = p.providerId === providerId;
            return (
              <Link
                key={p.providerId}
                href={buildProviderHref(p.providerId)}
                className={cn(
                  "rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors",
                  active
                    ? "bg-[#E8C4CC] text-[#171014] font-semibold"
                    : "border border-white/12 bg-[#16161B] text-warm-white/80 hover:border-white/25"
                )}
              >
                {p.displayName}
              </Link>
            );
          })}
        </div>
      </div>

      {/* Provider Identity */}
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#141418] p-5">
        <div className="flex items-center gap-3.5">
          {providerInfo?.icon && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={providerInfo.icon}
              alt={`${displayName} logo`}
              className="h-12 w-12 rounded-xl border border-white/10 bg-black/50 p-1 object-cover"
            />
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold text-warm-white">
                {displayName}
              </h1>
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[10px] font-semibold border",
                  statusLabel === "operational"
                    ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                    : "border-white/15 bg-white/5 text-muted"
                )}
              >
                {statusLabel === "operational" ? "Operational" : "Untested"}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-muted mt-0.5">
              {tagline} · Provider ID: <span className="font-mono">{providerId}</span>
            </p>
          </div>
        </div>

        {/* Provider-scoped Search */}
        <form
          id="provider-search"
          onSubmit={(e) => {
            e.preventDefault();
            void executeSearch(query);
          }}
          className="flex w-full sm:w-auto sm:min-w-[300px] items-center gap-2"
        >
          <div className="relative flex flex-1 items-center rounded-xl border border-white/15 bg-midnight px-3 h-10 focus-within:border-[#E8C4CC]">
            <Search className="h-4 w-4 text-muted shrink-0" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${displayName}...`}
              aria-label={`Search ${displayName}`}
              className="h-full w-full bg-transparent px-2 text-sm text-warm-white placeholder:text-muted-2 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setQuery("");
                  setSearchResults(null);
                  setSearchError(null);
                }}
                className="p-1 text-muted hover:text-warm-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={searchLoading}
            className="h-10 rounded-xl bg-[#E8C4CC] px-4 text-xs font-semibold text-[#171014] cursor-pointer"
          >
            {searchLoading ? "..." : "Go"}
          </button>
        </form>
      </header>

      {/* Search Results */}
      {searchError && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-gold/30 bg-gold/10 p-4 text-sm text-gold">
          <span>{searchError}</span>
          <button
            type="button"
            onClick={() => void executeSearch(query)}
            className="rounded-full border border-gold/40 px-3 py-1 text-xs font-medium cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {searchResults !== null && !searchError && (
        <section aria-label="Search results" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base sm:text-lg font-semibold text-warm-white">
              {searchResults.length > 0
                ? `Search results for "${query.trim()}"`
                : `No titles found for "${query.trim()}"`}
            </h2>
            <button
              type="button"
              onClick={() => {
                setSearchResults(null);
                setQuery("");
              }}
              className="text-xs text-muted hover:text-warm-white cursor-pointer"
            >
              Clear results
            </button>
          </div>
          {searchResults.length > 0 && (
            <div
              className={cn(
                "grid gap-3.5",
                cardAspect === "landscape"
                  ? "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
                  : "grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6"
              )}
            >
              {searchResults.map((item) => (
                <StreamingPosterCard
                  key={`page-search:${item.link}`}
                  providerId={providerId}
                  item={item}
                  defaultAspect={cardAspect}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Provider Catalog Error or Shelves */}
      {reloading ? (
        <div className="space-y-6">
          <StreamingShelfRow
            providerId={providerId}
            title="Loading shelves..."
            filter=""
            items={[]}
            cardAspect={cardAspect}
            loading
          />
        </div>
      ) : pageError ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#151519] p-5">
          <div className="flex items-center gap-3 text-sm text-warm-white/85">
            <AlertTriangle className="h-5 w-5 text-gold shrink-0" />
            <span>{pageError}</span>
          </div>
          <button
            type="button"
            onClick={() => void retryCatalog()}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#E8C4CC] px-4 py-2 text-xs font-semibold text-[#171014] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      ) : shelves.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#151519] p-6 text-center text-sm text-muted">
          No catalog shelves returned for {displayName}.
        </div>
      ) : (
        <div className="space-y-8">
          {shelves.map((entry) => (
            <StreamingShelfRow
              key={`${providerId}:${entry.shelf.filter}`}
              providerId={providerId}
              title={entry.shelf.title}
              filter={entry.shelf.filter}
              items={entry.items}
              loading={Boolean(entry.deferred)}
              cardAspect={cardAspect}
              error={entry.error}
              onRetry={() => void retryCatalog()}
            />
          ))}
        </div>
      )}
    </div>
  );
}
