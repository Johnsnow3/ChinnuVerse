"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Film } from "lucide-react";
import { cn } from "@/lib/utils";
import type { StreamingPostItem, StreamingProviderId } from "../types";
import { buildProviderTitleHref } from "../utils/route-builders";
import { OttBrandLogo } from "./OttBrandLogo";

export interface StreamingPosterCardProps {
  providerId: StreamingProviderId;
  item: StreamingPostItem;
  defaultAspect?: "poster" | "landscape";
  showProviderBadge?: boolean;
  className?: string;
}

export const StreamingPosterCard = React.memo(function StreamingPosterCard({
  providerId,
  item,
  defaultAspect = "poster",
  showProviderBadge = false,
  className,
}: StreamingPosterCardProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const isLandscape =
    defaultAspect === "landscape" ||
    (typeof item.aspectRatio === "number" && item.aspectRatio > 1.25);

  const href = buildProviderTitleHref(providerId, item.link);
  const badgeText =
    item.badge || (item.recentlyAdded ? "Recently added" : null);

  return (
    <Link
      href={href}
      className={cn(
        "group block shrink-0 snap-start focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8C4CC] rounded-xl",
        className
      )}
    >
      <div
        className={cn(
          "relative overflow-hidden rounded-xl border border-white/10 bg-[#141418] transition-[transform,border-color] duration-200 md:group-hover:scale-[1.02] group-hover:border-white/25",
          isLandscape ? "aspect-video" : "aspect-[2/3]"
        )}
      >
        {item.image && !imgFailed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.image}
            alt={item.title}
            loading="lazy"
            decoding="async"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover object-center"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[#16161B] p-3 text-center">
            <Film className="h-6 w-6 text-white/35" />
            <span className="line-clamp-2 text-xs text-white/60">
              {item.title}
            </span>
          </div>
        )}

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/75 via-black/20 to-transparent"
        />

        {showProviderBadge && (
          <span className="pointer-events-none absolute left-2 top-2 inline-flex h-6 items-center justify-center rounded-md border border-white/15 bg-midnight/85 px-1.5 backdrop-blur-sm shadow">
            <OttBrandLogo
              providerId={providerId}
              variant="badge"
              className={providerId === "NetflixMirror" ? "h-4 w-4" : ""}
            />
          </span>
        )}

        {badgeText && (
          <span className="absolute bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md bg-cinema-red px-2 py-0.5 text-[10px] font-semibold tracking-wide text-white shadow">
            {badgeText}
          </span>
        )}
      </div>

      <p className="mt-1.5 truncate text-xs sm:text-[13px] font-medium text-warm-white/90 group-hover:text-white">
        {item.title}
      </p>
    </Link>
  );
});
