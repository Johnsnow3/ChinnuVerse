import React, { Suspense } from "react";
import Link from "next/link";
import { Radio, Trophy, ArrowRight } from "lucide-react";
import { getMovieProviderService } from "@/lib/providers/service";
import { deduplicateCards } from "@/lib/providers/normalizer";
import { HeroSpotlight } from "@/components/home/HeroSpotlight";
import { HomeSearchSpotlight } from "@/components/home/HomeSearchSpotlight";
import { PersonalHomeRails } from "@/components/home/PersonalHomeRails";
import { GenreExploreStrip } from "@/components/home/GenreExploreStrip";
import { MovieRail } from "@/components/cinema/MovieRail";
import { DeferredMountSection } from "@/components/ui/DeferredMountSection";
import { ErrorState } from "@/components/ui/StateViews";
import { getPublishedCollections } from "@/lib/site/config";
import {
  getStreamingProviderCatalog,
  getStreamingProviderInfo,
  getStreamingProviderPosts,
} from "@/features/provider-streaming/server/chinnuapis-client";
import { listRegisteredProviders } from "@/features/provider-streaming/server/registry";
import {
  HomeStreamingPartnersSection,
  type HomeStreamingProviderCardData,
} from "@/features/provider-streaming/components/HomeStreamingPartnersSection";

export const dynamic = "force-dynamic";

async function HomeStreamingPartnersAsync() {
  const registered = listRegisteredProviders();
  const providers: HomeStreamingProviderCardData[] = await Promise.all(
    registered.map(async (entry): Promise<HomeStreamingProviderCardData> => {
      try {
        const [infoRes, catRes] = await Promise.allSettled([
          getStreamingProviderInfo(entry.providerId),
          getStreamingProviderCatalog(entry.providerId),
        ]);

        const iconUrl =
          infoRes.status === "fulfilled" && infoRes.value.icon
            ? infoRes.value.icon
            : entry.iconFallback;

        let firstShelf: HomeStreamingProviderCardData["firstShelf"] = null;
        if (catRes.status === "fulfilled" && catRes.value[0]) {
          const shelf = catRes.value[0];
          try {
            const posts = await getStreamingProviderPosts({
              provider: entry.providerId,
              filter: shelf.filter,
              page: 1,
            });
            firstShelf = { shelf, items: posts };
          } catch {
            firstShelf = null;
          }
        }

        return {
          providerId: entry.providerId,
          displayName: entry.displayName,
          tagline: entry.tagline,
          cardAspect: entry.cardAspect,
          brandTintClass: entry.brandTintClass,
          iconUrl,
          firstShelf,
          error:
            catRes.status === "rejected"
              ? catRes.reason instanceof Error
                ? catRes.reason.message
                : "Unavailable"
              : undefined,
        };
      } catch (err) {
        return {
          providerId: entry.providerId,
          displayName: entry.displayName,
          tagline: entry.tagline,
          cardAspect: entry.cardAspect,
          brandTintClass: entry.brandTintClass,
          iconUrl: entry.iconFallback,
          firstShelf: null,
          error: err instanceof Error ? err.message : "Unavailable",
        };
      }
    })
  );

  return <HomeStreamingPartnersSection providers={providers} />;
}

export default async function HomePage() {
  const service = getMovieProviderService();

  const [homepageRes, trendingRes, indianRes, popularRes, collections] =
    await Promise.allSettled([
      service.getHomepage(),
      service.getTrending(0, 18),
      service.getDailyTrendingIndianMovies(1, 18),
      service.getPopularSearches(),
      getPublishedCollections(),
    ]);

  const adminCollections =
    collections.status === "fulfilled"
      ? collections.value.filter((c) => c.items.length > 0)
      : [];

  const homepage =
    homepageRes.status === "fulfilled" ? homepageRes.value : null;
  const trendingItems =
    trendingRes.status === "fulfilled" ? trendingRes.value.items : [];
  const indianMovies =
    indianRes.status === "fulfilled" ? indianRes.value.items : [];
  const popularSearches =
    popularRes.status === "fulfilled" ? popularRes.value : [];

  const allFailed =
    !homepage && trendingItems.length === 0 && indianMovies.length === 0;

  if (allFailed) {
    return (
      <div className="mx-auto max-w-[1400px] px-4 py-12 md:px-8">
        <ErrorState
          title="Catalog service temporarily unreachable"
          description="Unable to load live titles right now. Please check your connection or retry shortly."
          secondaryHref="/"
          secondaryLabel="Retry Home"
        />
      </div>
    );
  }

  const heroItems =
    homepage && homepage.heroBanners.length > 0
      ? homepage.heroBanners
      : trendingItems.slice(0, 5);

  const curatedSections = (homepage?.sections ?? [])
    .filter((sec) => sec.items.length >= 3)
    .slice(0, 6);

  const allPool = deduplicateCards([
    ...heroItems,
    ...trendingItems,
    ...indianMovies,
    ...curatedSections.flatMap((s) => s.items),
  ]);

  const genres = Array.from(new Set(allPool.flatMap((i) => i.genres)))
    .filter((g) => g.toLowerCase() !== "adult")
    .sort((a, b) => a.localeCompare(b));

  const countries = Array.from(
    new Set(
      allPool
        .map((i) => i.country)
        .filter((c): c is string => Boolean(c))
    )
  ).sort((a, b) => a.localeCompare(b));

  return (
    <div className="mx-auto max-w-[1400px] space-y-8 px-4 pb-8 pt-0 md:space-y-12 md:px-8 md:py-7">
      <HeroSpotlight items={heroItems} />

      <PersonalHomeRails />

      {indianMovies.length > 0 ? (
        <MovieRail
          title="Trending in India Today"
          subtitle="Popular Indian releases across Hindi, Telugu, Tamil, Malayalam & Kannada"
          items={indianMovies.slice(0, 12)}
          seeAllHref="/discover?section=Indian+Movies"
          seeAllLabel="More"
        />
      ) : (
        <section
          aria-label="Trending in India Today"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-charcoal/80 p-5"
        >
          <div className="flex items-center gap-2.5">
            <span aria-hidden="true" className="h-6 w-1 rounded-full bg-cinema-red" />
            <div>
              <h2 className="text-lg font-semibold text-warm-white md:text-xl">
                Trending in India Today
              </h2>
              <p className="text-xs text-muted md:text-sm">
                Daily Indian trending picks are temporarily unavailable from the feed right now.
              </p>
            </div>
          </div>
          <Link
            href="/discover?section=Indian+Movies"
            className="inline-flex items-center rounded-full border border-border bg-midnight px-4 py-1.5 text-xs font-medium text-warm-white transition-colors hover:border-cinema-red/60"
          >
            Explore Indian Movies →
          </Link>
        </section>
      )}

      {trendingItems.length > 0 && (
        <MovieRail
          title="Trending Now"
          subtitle="Most watched movies and series right now"
          items={trendingItems.slice(0, 12)}
          seeAllHref="/discover?view=trending"
          seeAllLabel="More"
          ranked
        />
      )}

      <Suspense
        fallback={
          <div className="h-24 animate-pulse rounded-2xl border border-border bg-charcoal/50" />
        }
      >
        <HomeStreamingPartnersAsync />
      </Suspense>

      {adminCollections.length > 0 && (
        <DeferredMountSection fallbackHeightClass="min-h-[280px]">
          <div className="space-y-9 sm:space-y-12">
            {adminCollections.map((col) => (
              <MovieRail
                key={col.id}
                title={col.title}
                subtitle={col.description || "Curated selection"}
                items={col.items.slice(0, 12).map((item) => ({
                  id: `${item.providerKey}:${item.subjectId}`,
                  provider: item.providerKey,
                  providerId: item.subjectId,
                  subjectId: item.subjectId,
                  detailPath: item.detailPath ?? undefined,
                  title: item.titleSnapshot,
                  posterUrl: item.posterSnapshot ?? undefined,
                  genres: [],
                  mediaType: item.mediaType,
                  hasResource: true,
                }))}
                seeAllLabel="More"
              />
            ))}
          </div>
        </DeferredMountSection>
      )}

      {curatedSections.length > 0 && (
        <DeferredMountSection fallbackHeightClass="min-h-[320px]">
          <div className="space-y-9 sm:space-y-12">
            {curatedSections.map((section) => (
              <MovieRail
                key={section.id}
                title={section.title}
                items={section.items.slice(0, 12)}
                seeAllHref={`/discover?section=${encodeURIComponent(section.title)}`}
                seeAllLabel="More"
              />
            ))}
          </div>
        </DeferredMountSection>
      )}

      {/* Real Live TV & Live Sports Entry Banner */}
      <section
        aria-label="Live TV and Sports Broadcasts"
        className="grid gap-4 sm:grid-cols-2"
      >
        <Link
          href="/live-tv"
          className="group flex items-center justify-between gap-4 rounded-2xl border border-border bg-charcoal/90 p-5 transition-all hover:border-cinema-red/70 hover:bg-charcoal-elevated"
        >
          <div className="flex items-center gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-cinema-red/40 bg-cinema-red/15 text-cinema-red">
              <Radio className="h-5 w-5" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-base font-bold text-warm-white">
                  Live TV Channels
                </h2>
                <span className="rounded bg-cinema-red px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-white uppercase">
                  LIVE
                </span>
              </div>
              <p className="mt-0.5 text-xs text-muted">
                Browse news, entertainment, regional & global broadcasts
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-cinema-red" />
        </Link>

        <Link
          href="/live-tv?category=Live+Sports"
          className="group flex items-center justify-between gap-4 rounded-2xl border border-border bg-charcoal/90 p-5 transition-all hover:border-cinema-red/70 hover:bg-charcoal-elevated"
        >
          <div className="flex items-center gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-gold/40 bg-gold/10 text-gold">
              <Trophy className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold text-warm-white">
                Live Sports Arena
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                Jump straight to cricket, football, motorsport & live events
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-gold" />
        </Link>
      </section>

      <HomeSearchSpotlight popularSearches={popularSearches} />

      <GenreExploreStrip genres={genres} countries={countries} />
    </div>
  );
}
