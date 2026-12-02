import React from "react";
import { getMovieProviderService } from "@/lib/providers/service";
import { deduplicateCards } from "@/lib/providers/normalizer";
import {
  DiscoverCatalogClient,
  type DiscoverFiltersState,
  type DiscoverSort,
  type DiscoverType,
  type DiscoverView,
} from "@/components/discovery/DiscoverCatalogClient";
import type { MovieCard } from "@/types/media";

export const dynamic = "force-dynamic";

function applyInitialFilters(
  pool: MovieCard[],
  filters: DiscoverFiltersState
): MovieCard[] {
  let out = pool;
  if (filters.type !== "all") {
    out = out.filter((i) => i.mediaType === filters.type);
  }
  if (filters.genre) {
    const g = filters.genre.toLowerCase();
    out = out.filter((i) => i.genres.some((x) => x.toLowerCase() === g));
  }
  if (filters.country) {
    const c = filters.country.toLowerCase();
    out = out.filter((i) => i.country?.toLowerCase() === c);
  }
  if (filters.sort === "rating") {
    out = [...out].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
  } else if (filters.sort === "newest") {
    out = [...out].sort((a, b) =>
      (b.releaseDate || String(b.year ?? 0)).localeCompare(
        a.releaseDate || String(a.year ?? 0)
      )
    );
  } else if (filters.sort === "title") {
    out = [...out].sort((a, b) => a.title.localeCompare(b.title));
  }
  return out;
}

export default async function DiscoverPage({
  searchParams,
}: {
  searchParams: Promise<{
    view?: string;
    type?: string;
    genre?: string;
    country?: string;
    section?: string;
    sort?: string;
  }>;
}) {
  const params = await searchParams;
  const view: DiscoverView = params.view === "trending" ? "trending" : "all";
  const type: DiscoverType =
    params.type === "movie" || params.type === "series" ? params.type : "all";
  const sort: DiscoverSort =
    params.sort === "rating" ||
    params.sort === "newest" ||
    params.sort === "title"
      ? params.sort
      : "featured";

  const initialFilters: DiscoverFiltersState = {
    view,
    type,
    genre: (params.genre ?? "").trim(),
    country: (params.country ?? "").trim(),
    section: (params.section ?? "").trim(),
    sort,
  };

  const service = getMovieProviderService();

  const isIndianSection =
    initialFilters.section.toLowerCase() === "indian movies";
  const isIndiaCountry = initialFilters.country.toLowerCase() === "india";

  const [homepageRes, trendingRes, indianRes] = await Promise.allSettled([
    service.getHomepage(),
    service.getTrending(0, 24),
    service.getLatestIndianMovies(1, 24),
  ]);

  const homepage =
    homepageRes.status === "fulfilled" ? homepageRes.value : null;
  const trendingItems =
    trendingRes.status === "fulfilled" ? trendingRes.value.items : [];
  const indianData =
    indianRes.status === "fulfilled"
      ? indianRes.value
      : { items: [], hasMore: false };

  const initialError =
    !homepage && trendingItems.length === 0 && indianData.items.length === 0
      ? "Catalog service temporarily failed to respond."
      : null;

  const sections = [
    "Indian Movies",
    ...(homepage?.sections ?? [])
      .map((s) => s.title)
      .filter((t) => t.toLowerCase() !== "indian movies"),
  ];

  let pool: MovieCard[] = [];
  if (isIndianSection) {
    pool = indianData.items;
  } else if (view === "trending") {
    pool = trendingItems;
  } else if (initialFilters.section && homepage) {
    const matched = homepage.sections.find(
      (s) => s.title.toLowerCase() === initialFilters.section.toLowerCase()
    );
    pool = matched ? matched.items : [];
  } else {
    pool = deduplicateCards([
      ...trendingItems,
      ...(isIndiaCountry ? indianData.items : []),
      ...(homepage?.sections.flatMap((s) => s.items) ?? []),
      ...indianData.items,
    ]);
  }

  const availableGenres = Array.from(new Set(pool.flatMap((i) => i.genres)))
    .filter((g) => g.toLowerCase() !== "adult" && g.toLowerCase() !== "erotic")
    .sort((a, b) => a.localeCompare(b));

  const availableCountries = Array.from(
    new Set(
      pool
        .map((i) => i.country)
        .filter((c): c is string => Boolean(c))
    )
  ).sort((a, b) => a.localeCompare(b));

  const filtered = applyInitialFilters(pool, initialFilters);

  return (
    <DiscoverCatalogClient
      initialFilters={initialFilters}
      initialItems={filtered}
      initialHasMore={
        isIndianSection
          ? indianData.hasMore
          : view === "trending"
          ? pool.length >= 18
          : true
      }
      availableGenres={availableGenres}
      availableCountries={availableCountries}
      sections={sections}
      initialError={initialError}
    />
  );
}
