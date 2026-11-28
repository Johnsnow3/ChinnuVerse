import React from "react";
import { getMovieProviderService } from "@/lib/providers/service";
import {
  SearchCatalogClient,
  type SearchSubjectFilter,
} from "@/components/discovery/SearchCatalogClient";
import type { SearchResultPage } from "@/types/provider";

export const dynamic = "force-dynamic";

function parseSubjectFilter(raw?: string): SearchSubjectFilter {
  if (raw === "MOVIES" || raw === "TV_SERIES") return raw;
  return "ALL";
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; type?: string; page?: string }>;
}) {
  const params = await searchParams;
  const query = (params.q ?? "").trim();
  const type = parseSubjectFilter(params.type);
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);

  const service = getMovieProviderService();

  const [popularRes, searchRes] = await Promise.allSettled([
    service.getPopularSearches(),
    query
      ? service.search({
          query,
          subjectType: type,
          page,
          perPage: 18,
        })
      : Promise.resolve(null),
  ]);

  const popularSearches =
    popularRes.status === "fulfilled" ? popularRes.value : [];

  let initialResults: SearchResultPage | null = null;
  let initialError: string | null = null;
  if (query) {
    if (searchRes.status === "fulfilled") {
      initialResults = searchRes.value;
    } else {
      initialError = "Search providers are temporarily unavailable.";
    }
  }

  return (
    <SearchCatalogClient
      initialQuery={query}
      initialType={type}
      initialResults={initialResults}
      initialError={initialError}
      popularSearches={popularSearches}
    />
  );
}
