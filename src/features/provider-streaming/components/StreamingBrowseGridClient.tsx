"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, Loader2, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import type { StreamingPostItem, StreamingProviderId } from "../types";
import { buildProviderHref } from "../utils/route-builders";
import { StreamingPosterCard } from "./StreamingPosterCard";

interface StreamingBrowseGridClientProps {
  providerId: StreamingProviderId;
  displayName: string;
  filter: string;
  cardAspect: "poster" | "landscape";
  initialItems: StreamingPostItem[];
  initialError?: string | null;
}

export function StreamingBrowseGridClient({
  providerId,
  displayName,
  filter,
  cardAspect,
  initialItems,
  initialError = null,
}: StreamingBrowseGridClientProps) {
  const [items, setItems] = useState<StreamingPostItem[]>(initialItems);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(initialItems.length >= 10);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const loadNextPage = async () => {
    if (loadingMore || !hasMore) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const nextPage = page + 1;
    setLoadingMore(true);
    setError(null);

    try {
      const res = await fetch(
        `/api/providers/streaming/${encodeURIComponent(providerId)}/posts?filter=${encodeURIComponent(filter)}&page=${nextPage}`,
        { signal: controller.signal, cache: "no-store" }
      );
      const json = (await res.json()) as {
        success?: boolean;
        data?: StreamingPostItem[];
        error?: { message?: string };
      };
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error?.message || "Failed to load next page.");
      }

      if (json.data.length === 0) {
        setHasMore(false);
      } else {
        setItems((prev) => {
          const seen = new Set(prev.map((x) => x.link));
          const uniqueNew = json.data!.filter((x) => !seen.has(x.link));
          if (uniqueNew.length === 0) {
            setHasMore(false);
          }
          return [...prev, ...uniqueNew];
        });
        setPage(nextPage);
        if (json.data.length < 10) {
          setHasMore(false);
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError(
        err instanceof Error ? err.message : "Unable to load more titles."
      );
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-6 px-4 py-6 sm:py-8 md:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href={buildProviderHref(providerId)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/12 bg-[#16161B] text-warm-white hover:border-[#E8C4CC]/60"
            aria-label={`Back to ${displayName}`}
          >
            <ChevronLeft className="h-5 w-5" />
          </Link>
          <div>
            <p className="text-xs font-medium text-[#E8C4CC]">{displayName}</p>
            <h1 className="text-xl sm:text-2xl font-bold text-warm-white">
              {filter || "Browse Catalogue"}
            </h1>
          </div>
        </div>

        <span className="text-xs text-muted tabular-nums">
          {items.length} titles loaded
        </span>
      </div>

      {error && items.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#151519] p-5">
          <p className="text-sm text-warm-white/85">{error}</p>
          <button
            type="button"
            onClick={() => void loadNextPage()}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#E8C4CC] px-4 py-2 text-xs font-semibold text-[#171014] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#151519] p-8 text-center text-sm text-muted">
          No titles returned for this shelf.
        </div>
      ) : (
        <>
          <div
            className={cn(
              "grid gap-3.5 sm:gap-4",
              cardAspect === "landscape"
                ? "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
                : "grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6"
            )}
          >
            {items.map((item) => (
              <StreamingPosterCard
                key={`${providerId}:${item.link}`}
                providerId={providerId}
                item={item}
                defaultAspect={cardAspect}
              />
            ))}
          </div>

          {error && (
            <p className="text-center text-xs text-gold">{error}</p>
          )}

          {hasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void loadNextPage()}
                className="inline-flex h-11 items-center gap-2 rounded-full border border-white/15 bg-[#19191F] px-6 text-sm font-medium text-warm-white hover:border-[#E8C4CC]/60 disabled:opacity-60 cursor-pointer"
              >
                {loadingMore && <Loader2 className="h-4 w-4 animate-spin" />}
                {loadingMore ? "Loading page..." : "Load more"}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
