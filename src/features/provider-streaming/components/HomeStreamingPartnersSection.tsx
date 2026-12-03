import React from "react";
import Link from "next/link";
import { ArrowRight, Tv } from "lucide-react";
import { cn } from "@/lib/utils";
import { DeferredMountSection } from "@/components/ui/DeferredMountSection";
import type {
  StreamingCatalogShelf,
  StreamingPostItem,
  StreamingProviderId,
} from "../types";
import { buildProviderHref } from "../utils/route-builders";
import { StreamingShelfRow } from "./StreamingShelfRow";

export interface HomeStreamingProviderCardData {
  providerId: StreamingProviderId;
  displayName: string;
  tagline: string;
  cardAspect: "poster" | "landscape";
  brandTintClass: string;
  iconUrl?: string;
  firstShelf?: {
    shelf: StreamingCatalogShelf;
    items: StreamingPostItem[];
  } | null;
  error?: string | null;
}

export function HomeStreamingPartnersSection({
  providers,
}: {
  providers: HomeStreamingProviderCardData[];
}) {
  if (providers.length === 0) return null;

  return (
    <section
      aria-label="Netflix, Disney+, and Prime Video Partners"
      className="space-y-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="h-6 w-1 rounded-full bg-[#E8C4CC]"
          />
          <div>
            <h2 className="text-lg font-semibold text-warm-white md:text-xl">
              Browse by Streaming Partner
            </h2>
            <p className="text-xs text-muted md:text-sm">
              Explore live catalogues from Netflix, Disney+, and Prime Video in a dedicated player.
            </p>
          </div>
        </div>

        <Link
          href="/providers"
          className="inline-flex items-center gap-1 rounded-full border border-border bg-charcoal px-3.5 py-1.5 text-xs font-medium text-warm-white transition-colors hover:border-[#E8C4CC]/60"
        >
          Open Hub
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* 3 Provider Cards */}
      <div className="grid gap-3 sm:grid-cols-3">
        {providers.map((p) => (
          <Link
            key={p.providerId}
            href={buildProviderHref(p.providerId)}
            className={cn(
              "group flex items-center justify-between gap-3 rounded-2xl border border-border bg-gradient-to-br p-4 transition-all hover:border-[#E8C4CC]/60",
              p.brandTintClass
            )}
          >
            <div className="flex min-w-0 items-center gap-3">
              {p.iconUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={p.iconUrl}
                  alt={p.displayName}
                  loading="lazy"
                  className="h-11 w-11 shrink-0 rounded-xl border border-white/10 bg-black/50 p-1 object-cover"
                />
              ) : (
                <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-black/50 text-warm-white">
                  <Tv className="h-5 w-5" />
                </span>
              )}
              <div className="min-w-0">
                <p className="text-sm sm:text-base font-bold text-warm-white truncate">
                  {p.displayName}
                </p>
                <p className="text-xs text-muted truncate">{p.tagline}</p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-[#E8C4CC]" />
          </Link>
        ))}
      </div>

      {/* Distinct Primary Shelf per Available Provider (deferred below-the-fold mount on mobile) */}
      <DeferredMountSection fallbackHeightClass="min-h-[260px]">
        <div className="space-y-7">
          {providers.map((p) => {
            if (p.firstShelf && p.firstShelf.items.length > 0) {
              return (
                <StreamingShelfRow
                  key={`${p.providerId}:${p.firstShelf.shelf.filter}`}
                  providerId={p.providerId}
                  title={`${p.firstShelf.shelf.title} · ${p.displayName}`}
                  filter={p.firstShelf.shelf.filter}
                  items={p.firstShelf.items.slice(0, 12)}
                  cardAspect={p.cardAspect}
                />
              );
            }
            if (p.error) {
              return (
                <div
                  key={`${p.providerId}:err`}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-charcoal/70 p-4 text-xs text-muted"
                >
                  <span>
                    {p.displayName} shelf unavailable right now ({p.error})
                  </span>
                  <Link
                    href={buildProviderHref(p.providerId)}
                    className="font-medium text-[#E8C4CC] hover:underline shrink-0"
                  >
                    Open {p.displayName} →
                  </Link>
                </div>
              );
            }
            return null;
          })}
        </div>
      </DeferredMountSection>
    </section>
  );
}
