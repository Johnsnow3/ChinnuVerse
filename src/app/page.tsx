import React from "react";
import Link from "next/link";
import { getMovieProviderService } from "@/lib/providers/service";
import { deduplicateCards } from "@/lib/providers/normalizer";
import { HeroSpotlight } from "@/components/home/HeroSpotlight";
import { HomeSearchSpotlight } from "@/components/home/HomeSearchSpotlight";
import { PersonalHomeRails } from "@/components/home/PersonalHomeRails";
import { GenreExploreStrip } from "@/components/home/GenreExploreStrip";
import { MovieRail } from "@/components/cinema/MovieRail";
import { ErrorState } from "@/components/ui/StateViews";
import { getPublishedCollections } from "@/lib/site/config";

export const dynamic = "force-dynamic";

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
      <div className="mx-auto max-w-[1320px] px-4 py-12 md:px-8">
        <ErrorState
          title="Catalog providers are temporarily unreachable"
          description="Both MovieBox and JSMovieBox failed to respond. Please check your connection or retry shortly."
          secondaryHref="/discover"
          secondaryLabel="Try Discover"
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
    <div className="mx-auto max-w-[1320px] space-y-10 px-4 py-6 md:space-y-12 md:px-8 md:py-8">
      <HeroSpotlight items={heroItems} />

      {indianMovies.length > 0 ? (
        <MovieRail
          title="Trending in India Today"
          subtitle="Live trending and popular Indian movies across Hindi, Telugu, Tamil, Malayalam & Kannada"
          items={indianMovies}
          seeAllHref="/discover?section=Indian+Movies"
        />
      ) : (
        <section
          aria-label="Trending in India Today"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-charcoal/80 p-5"
        >
          <div>
            <h2 className="text-lg font-semibold text-warm-white md:text-xl">
              Trending in India Today
            </h2>
            <p className="text-xs text-muted md:text-sm">
              Daily Indian trending picks are temporarily unavailable from the feed right now.
            </p>
          </div>
          <Link
            href="/discover?section=Indian+Movies"
            className="inline-flex items-center rounded-full border border-border bg-midnight px-4 py-1.5 text-xs font-medium text-warm-white transition-colors hover:border-cinema-red/60"
          >
            Explore Indian Movies →
          </Link>
        </section>
      )}

      <HomeSearchSpotlight popularSearches={popularSearches} />

      <PersonalHomeRails />

      {trendingItems.length > 0 && (
        <MovieRail
          title="Trending Now"
          subtitle="Most watched movies and series right now"
          items={trendingItems}
          seeAllHref="/discover?view=trending"
          ranked
        />
      )}

      {adminCollections.map((col) => (
        <MovieRail
          key={col.id}
          title={col.title}
          subtitle={col.description || "Curated selection"}
          items={col.items.map((item) => ({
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
        />
      ))}

      {curatedSections.map((section) => (
        <MovieRail
          key={section.id}
          title={section.title}
          items={section.items}
          seeAllHref={`/discover?section=${encodeURIComponent(section.title)}`}
        />
      ))}

      <GenreExploreStrip genres={genres} countries={countries} />
    </div>
  );
}
