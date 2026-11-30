import type {
  MediaResolutionBundle,
  MovieCard,
  ProviderKey,
  SubtitleTrack,
  TitleDetails,
} from "@/types/media";
import type {
  HomepagePayload,
  MovieProvider,
  ProviderHealthStatus,
  SearchResultPage,
  SearchSuggestionItem,
} from "@/types/provider";
import { fetchValidatedUpstream } from "./http";
import {
  deduplicateCards,
  isUnsafeAdultSubject,
  normalizeHomepage,
  normalizeMediaBundle,
  normalizeSearchResults,
  normalizeSubjectCard,
  normalizeSubtitleList,
  normalizeSuggestions,
  normalizeTitleDetails,
} from "./normalizer";
import {
  upstreamHomepageSchema,
  upstreamItemDetailsSchema,
  upstreamMediaSchema,
  upstreamPopularSearchesSchema,
  upstreamRecommendationsSchema,
  upstreamSearchSchema,
  upstreamSubtitlesResponseSchema,
  upstreamSuggestionsSchema,
  upstreamTrendingSchema,
} from "./schemas";

export interface AdapterOptions {
  fetchImpl?: typeof fetch;
  filterAdult?: boolean;
  timeoutMs?: number;
}

class MovieBoxCompatibleProvider implements MovieProvider {
  public readonly baseUrl: string;
  private readonly fetchImpl?: typeof fetch;
  private readonly filterAdult: boolean;
  private readonly timeoutMs: number;

  constructor(
    public readonly key: ProviderKey,
    baseUrl: string,
    options: AdapterOptions = {}
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.fetchImpl = options.fetchImpl;
    this.filterAdult = options.filterAdult ?? true;
    this.timeoutMs = options.timeoutMs ?? 8000;
  }

  private buildUrl(pathname: string, query?: Record<string, string | number>): string {
    const url = new URL(`${this.baseUrl}${pathname}`);
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        url.searchParams.set(k, String(v));
      }
    }
    return url.toString();
  }

  async homepage(): Promise<HomepagePayload> {
    const url = this.buildUrl("/api/homepage");
    const { data } = await fetchValidatedUpstream(url, upstreamHomepageSchema, {
      fetchImpl: this.fetchImpl,
      timeoutMs: this.timeoutMs,
    });
    return normalizeHomepage(this.key, data, this.filterAdult);
  }

  async trending(page = 0, perPage = 18): Promise<MovieCard[]> {
    const url = this.buildUrl("/api/trending", { page, perPage });
    const { data } = await fetchValidatedUpstream(url, upstreamTrendingSchema, {
      fetchImpl: this.fetchImpl,
      timeoutMs: this.timeoutMs,
    });
    const cards = data.data.subjectList
      .filter((s) => !(this.filterAdult && isUnsafeAdultSubject(s)))
      .map((s) => normalizeSubjectCard(this.key, s));
    return deduplicateCards(cards, this.filterAdult);
  }

  async popularSearches(): Promise<string[]> {
    const url = this.buildUrl("/api/popular-searches");
    const { data } = await fetchValidatedUpstream(
      url,
      upstreamPopularSearchesSchema,
      {
        fetchImpl: this.fetchImpl,
        timeoutMs: this.timeoutMs,
      }
    );
    return data.data.everyoneSearch.map((x) => x.title.trim()).filter(Boolean);
  }

  async search(params: {
    query: string;
    subjectType?: "ALL" | "MOVIES" | "TV_SERIES";
    page?: number;
    perPage?: number;
  }): Promise<SearchResultPage> {
    const page = params.page ?? 1;
    const perPage = params.perPage ?? 18;
    const url = this.buildUrl("/api/search", {
      query: params.query,
      subjectType: params.subjectType ?? "ALL",
      page,
      perPage,
    });
    const { data } = await fetchValidatedUpstream(url, upstreamSearchSchema, {
      fetchImpl: this.fetchImpl,
      timeoutMs: this.timeoutMs,
    });
    return normalizeSearchResults(
      this.key,
      params.query,
      page,
      perPage,
      data,
      this.filterAdult
    );
  }

  async suggestions(query: string, perPage = 10): Promise<SearchSuggestionItem[]> {
    const url = this.buildUrl("/api/search-suggestions", { query, perPage });
    const { data } = await fetchValidatedUpstream(
      url,
      upstreamSuggestionsSchema,
      {
        fetchImpl: this.fetchImpl,
        timeoutMs: Math.min(this.timeoutMs, 5500),
      }
    );
    return normalizeSuggestions(this.key, data, this.filterAdult);
  }

  async details(subjectId: string): Promise<TitleDetails> {
    const url = this.buildUrl("/api/item-details", { subjectId });
    const { data } = await fetchValidatedUpstream(
      url,
      upstreamItemDetailsSchema,
      {
        fetchImpl: this.fetchImpl,
        timeoutMs: this.timeoutMs,
      }
    );
    return normalizeTitleDetails(this.key, data);
  }

  async recommendations(
    subjectId: string,
    page = 1,
    perPage = 18
  ): Promise<MovieCard[]> {
    const url = this.buildUrl("/api/recommendations", {
      subjectId,
      page,
      perPage,
    });
    const { data } = await fetchValidatedUpstream(
      url,
      upstreamRecommendationsSchema,
      {
        fetchImpl: this.fetchImpl,
        timeoutMs: this.timeoutMs,
      }
    );
    const cards = data.data.items
      .filter((s) => !(this.filterAdult && isUnsafeAdultSubject(s)))
      .map((s) =>
        normalizeTitleDetails(this.key, {
          status: "success",
          data: { subject: s, stars: [], resource: null, metadata: null, isForbid: false },
        })
      );
    return deduplicateCards(cards, this.filterAdult);
  }

  async media(params: {
    subjectId: string;
    detailPath: string;
    season?: number;
    episode?: number;
  }): Promise<MediaResolutionBundle> {
    const season = params.season ?? 0;
    const episode = params.episode ?? 0;
    const url = this.buildUrl("/api/media", {
      subjectId: params.subjectId,
      detailPath: params.detailPath,
      season,
      episode,
    });
    const { data } = await fetchValidatedUpstream(url, upstreamMediaSchema, {
      fetchImpl: this.fetchImpl,
      timeoutMs: Math.max(this.timeoutMs, 18_000),
    });
    return normalizeMediaBundle(
      this.key,
      {
        subjectId: params.subjectId,
        detailPath: params.detailPath,
        season,
        episode,
      },
      data
    );
  }

  async subtitles(params: {
    subjectId: string;
    detailPath: string;
    season?: number;
    episode?: number;
  }): Promise<SubtitleTrack[]> {
    const season = params.season ?? 0;
    const episode = params.episode ?? 0;
    const url = this.buildUrl("/api/subtitles", {
      subjectId: params.subjectId,
      detailPath: params.detailPath,
      season,
      episode,
    });
    const { data } = await fetchValidatedUpstream(
      url,
      upstreamSubtitlesResponseSchema,
      {
        fetchImpl: this.fetchImpl,
        timeoutMs: this.timeoutMs,
      }
    );
    return normalizeSubtitleList(data.data?.data?.captions ?? []);
  }

  async healthcheck(): Promise<ProviderHealthStatus> {
    const started = Date.now();
    try {
      const url = this.buildUrl("/api/popular-searches");
      const { statusCode, latencyMs } = await fetchValidatedUpstream(
        url,
        upstreamPopularSearchesSchema,
        {
          fetchImpl: this.fetchImpl,
          timeoutMs: 4500,
          maxRetries: 0,
        }
      );
      return {
        provider: this.key,
        healthy: true,
        latencyMs,
        statusCode,
        checkedAt: new Date().toISOString(),
      };
    } catch (err) {
      return {
        provider: this.key,
        healthy: false,
        latencyMs: Date.now() - started,
        checkedAt: new Date().toISOString(),
        error: err instanceof Error ? err.message : "Healthcheck failed",
      };
    }
  }
}

export class MovieBoxProvider extends MovieBoxCompatibleProvider {
  constructor(baseUrl: string, options: AdapterOptions = {}) {
    super("moviebox", baseUrl, options);
  }
}

export class JSMovieBoxProvider extends MovieBoxCompatibleProvider {
  constructor(baseUrl: string, options: AdapterOptions = {}) {
    super("jsmoviebox", baseUrl, options);
  }
}
