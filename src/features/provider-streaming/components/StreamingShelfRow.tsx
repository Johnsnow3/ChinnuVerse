"use client";

import React from "react";
import Link from "next/link";
import { ChevronRight, RefreshCw, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import type { StreamingPostItem, StreamingProviderId } from "../types";
import { buildProviderBrowseHref } from "../utils/route-builders";
import { StreamingPosterCard } from "./StreamingPosterCard";

export interface StreamingShelfRowProps {
  providerId: StreamingProviderId;
  title: string;
  filter: string;
  items: StreamingPostItem[];
  cardAspect?: "poster" | "landscape";
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  seeAllHref?: string;
}

export function StreamingShelfRow({
  providerId,
  title,
  filter,
  items,
  cardAspect = "poster",
  loading = false,
  error = null,
  onRetry,
  seeAllHref,
}: StreamingShelfRowProps) {
  const resolvedHref =
    seeAllHref ?? buildProviderBrowseHref(providerId, filter);

  const isLandscape = cardAspect === "landscape";

  return (
    <section
      aria-label={title}
      className="cv-rail-contain space-y-3"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base sm:text-lg md:text-xl font-semibold tracking-tight text-warm-white truncate">
          {title}
        </h2>
        <Link
          href={resolvedHref}
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/12 bg-[#1A1A20] px-3 py-1 text-xs font-medium text-warm-white/90 transition-colors hover:border-[#E8C4CC]/50 hover:text-white"
        >
          <span>See all</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {loading ? (
        <div className="flex gap-3 overflow-hidden">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className={cn(
                "shrink-0 animate-pulse rounded-xl bg-white/[0.06]",
                isLandscape
                  ? "w-[68%] sm:w-[42%] md:w-[30%] lg:w-[23%] aspect-video"
                  : "w-[33%] sm:w-[24%] md:w-[19%] lg:w-[15%] aspect-[2/3]"
              )}
            />
          ))}
        </div>
      ) : error ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#141418] p-4">
          <div className="flex items-center gap-2.5 text-sm text-warm-white/80">
            <AlertCircle className="h-4 w-4 shrink-0 text-gold" />
            <span>{error}</span>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-charcoal px-3 py-1.5 text-xs font-medium text-warm-white hover:border-[#E8C4CC]/50 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry shelf
            </button>
          )}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#141418] p-4 text-xs text-muted">
          No titles returned for {title}.
        </div>
      ) : (
        <div className="no-scrollbar -mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-2 touch-pan-x">
          {items.map((item) => (
            <StreamingPosterCard
              key={`${providerId}:${filter}:${item.link}`}
              providerId={providerId}
              item={item}
              defaultAspect={cardAspect}
              className={
                isLandscape
                  ? "w-[68%] sm:w-[42%] md:w-[30%] lg:w-[23%]"
                  : "w-[33%] sm:w-[24%] md:w-[19%] lg:w-[15.2%]"
              }
            />
          ))}
        </div>
      )}
    </section>
  );
}
