import { getServerEnv } from "@/lib/env";
import { recordProviderEvent } from "@/lib/observability/logger";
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
import { METADATA_TTL_MS, MetadataTtlCache, type CacheStats } from "./cache";
import { ProviderCircuitBreaker, type CircuitSnapshot } from "./circuit-breaker";
import { JSMovieBoxProvider, MovieBoxProvider } from "./moviebox-adapter";
import { ProviderUpstreamError } from "./http";

export interface ProviderServiceConfig {
  primary?: MovieProvider;
  fallback?: MovieProvider;
  cache?: MetadataTtlCache;
  breakers?: Record<ProviderKey, ProviderCircuitBreaker>;
}

export class AllProvidersFailedError extends Error {
  constructor(
    message: string,
    public readonly errors: Array<{ provider: ProviderKey; error: string }>
  ) {
    super(message);
    this.name = "AllProvidersFailedError";
  }
}

function makeRequestId(): string {
  return `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export class MovieProviderService {
  private readonly providers: Record<ProviderKey, MovieProvider>;
  private readonly cache: MetadataTtlCache;
  private readonly breakers: Record<ProviderKey, ProviderCircuitBreaker>;

  constructor(config: ProviderServiceConfig = {}) {
    const env = config.primary && config.fallback ? null : getServerEnv();
    this.providers = {
      moviebox:
        config.primary ??
        new MovieBoxProvider(
          env?.MOVIEBOX_API_BASE_URL || "https://movieboxapi.vercel.app"
        ),
      jsmoviebox:
        config.fallback ??
        new JSMovieBoxProvider(
          env?.JSMOVIEBOX_API_BASE_URL || "https://jsmovieboxapi.vercel.app"
        ),
    };
    this.cache = config.cache ?? new MetadataTtlCache(400);
    this.breakers = config.breakers ?? {
      moviebox: new ProviderCircuitBreaker("moviebox", 3, 30_000),
      jsmoviebox: new ProviderCircuitBreaker("jsmoviebox", 3, 30_000),
    };
  }

  private getOrder(preferred?: ProviderKey): [ProviderKey, ProviderKey] {
    return preferred === "jsmoviebox"
      ? ["jsmoviebox", "moviebox"]
      : ["moviebox", "jsmoviebox"];
  }

  private async executeWithFallback<T>(options: {
    routeKey: string;
    cacheKey?: string;
    ttlMs?: number;
    preferredProvider?: ProviderKey;
    shouldFallbackOnResult?: (val: T) => boolean;
    run: (provider: MovieProvider) => Promise<T>;
    attachMeta?: (val: T, provider: ProviderKey, fallbackUsed: boolean) => T;
  }): Promise<T> {
    const requestId = makeRequestId();

    if (options.cacheKey && options.ttlMs && options.ttlMs > 0) {
      const cached = this.cache.get<T>(options.cacheKey);
      if (cached !== null) {
        return cached;
      }
    }

    const order = this.getOrder(options.preferredProvider);
    const errors: Array<{ provider: ProviderKey; error: string }> = [];

    for (let idx = 0; idx < order.length; idx++) {
      const key = order[idx]!;
      const provider = this.providers[key];
      const breaker = this.breakers[key];
      const fallbackUsed = idx > 0;

      if (!breaker.canAttempt()) {
        const msg = "Circuit breaker open";
        errors.push({ provider: key, error: msg });
        recordProviderEvent({
          requestId,
          provider: key,
          routeKey: options.routeKey,
          status: "circuit_open",
          latencyMs: 0,
          fallbackUsed,
          cacheHit: false,
          error: msg,
        });
        continue;
      }

      const started = Date.now();
      try {
        const rawResult = await options.run(provider);
        const latencyMs = Date.now() - started;

        // If primary returned unusable/empty data on media/details and fallback might help
        if (
          idx === 0 &&
          options.shouldFallbackOnResult &&
          options.shouldFallbackOnResult(rawResult)
        ) {
          errors.push({
            provider: key,
            error: "Empty playable result from primary provider",
          });
          recordProviderEvent({
            requestId,
            provider: key,
            routeKey: options.routeKey,
            status: "error",
            latencyMs,
            fallbackUsed,
            cacheHit: false,
            error: "Empty playable result from primary provider",
          });
          continue;
        }

        breaker.recordSuccess();
        recordProviderEvent({
          requestId,
          provider: key,
          routeKey: options.routeKey,
          status: "success",
          statusCode: 200,
          latencyMs,
          fallbackUsed,
          cacheHit: false,
        });

        const finalResult = options.attachMeta
          ? options.attachMeta(rawResult, key, fallbackUsed)
          : rawResult;

        if (options.cacheKey && options.ttlMs && options.ttlMs > 0) {
          this.cache.set(options.cacheKey, finalResult, options.ttlMs);
        }

        return finalResult;
      } catch (err) {
        const latencyMs = Date.now() - started;
        const message = err instanceof Error ? err.message : "Provider error";
        const statusCode =
          err instanceof ProviderUpstreamError ? err.statusCode : undefined;

        breaker.recordFailure(message);
        errors.push({ provider: key, error: message });
        recordProviderEvent({
          requestId,
          provider: key,
          routeKey: options.routeKey,
          status: "error",
          statusCode,
          latencyMs,
          fallbackUsed,
          cacheHit: false,
          error: message,
        });
      }
    }

    throw new AllProvidersFailedError(
      `All providers failed for ${options.routeKey}`,
      errors
    );
  }

  async getHomepage(preferredProvider?: ProviderKey): Promise<HomepagePayload> {
    return this.executeWithFallback({
      routeKey: "homepage",
      cacheKey: `homepage:${preferredProvider ?? "default"}`,
      ttlMs: METADATA_TTL_MS.homepage,
      preferredProvider,
      run: (p) => p.homepage(),
      attachMeta: (val, provider, fallbackUsed) => ({
        ...val,
        provider,
        fallbackUsed,
      }),
    });
  }

  async getTrending(page = 0, perPage = 18): Promise<{
    provider: ProviderKey;
    fallbackUsed: boolean;
    items: MovieCard[];
  }> {
    return this.executeWithFallback<{
      provider: ProviderKey;
      fallbackUsed: boolean;
      items: MovieCard[];
    }>({
      routeKey: "trending",
      cacheKey: `trending:${page}:${perPage}`,
      ttlMs: METADATA_TTL_MS.trending,
      run: async (p) => ({
        provider: p.key,
        fallbackUsed: false,
        items: await p.trending(page, perPage),
      }),
      attachMeta: (val, provider, fallbackUsed) => ({
        ...val,
        provider,
        fallbackUsed,
      }),
    });
  }

  async getPopularSearches(): Promise<string[]> {
    return this.executeWithFallback({
      routeKey: "popular-searches",
      cacheKey: "popular-searches",
      ttlMs: METADATA_TTL_MS.popularSearches,
      run: (p) => p.popularSearches(),
    });
  }

  async search(params: {
    query: string;
    subjectType?: "ALL" | "MOVIES" | "TV_SERIES";
    page?: number;
    perPage?: number;
  }): Promise<SearchResultPage> {
    const cleanQuery = params.query.trim();
    const subjectType = params.subjectType ?? "ALL";
    const page = params.page ?? 1;
    const perPage = params.perPage ?? 18;

    return this.executeWithFallback({
      routeKey: "search",
      cacheKey: `search:${cleanQuery.toLowerCase()}:${subjectType}:${page}:${perPage}`,
      ttlMs: METADATA_TTL_MS.search,
      run: (p) => p.search({ query: cleanQuery, subjectType, page, perPage }),
      attachMeta: (val, provider, fallbackUsed) => ({
        ...val,
        provider,
        fallbackUsed,
      }),
    });
  }

  async getSuggestions(
    query: string,
    perPage = 10
  ): Promise<SearchSuggestionItem[]> {
    const cleanQuery = query.trim();
    if (!cleanQuery) return [];
    return this.executeWithFallback({
      routeKey: "suggestions",
      cacheKey: `suggestions:${cleanQuery.toLowerCase()}:${perPage}`,
      ttlMs: METADATA_TTL_MS.suggestions,
      run: (p) => p.suggestions(cleanQuery, perPage),
    });
  }

  async getDetails(
    subjectId: string,
    preferredProvider?: ProviderKey
  ): Promise<TitleDetails> {
    return this.executeWithFallback({
      routeKey: "item-details",
      cacheKey: `details:${preferredProvider ?? "default"}:${subjectId}`,
      ttlMs: METADATA_TTL_MS.details,
      preferredProvider,
      run: (p) => p.details(subjectId),
    });
  }

  async getRecommendations(
    subjectId: string,
    preferredProvider?: ProviderKey,
    page = 1,
    perPage = 18
  ): Promise<MovieCard[]> {
    return this.executeWithFallback({
      routeKey: "recommendations",
      cacheKey: `recs:${preferredProvider ?? "default"}:${subjectId}:${page}:${perPage}`,
      ttlMs: METADATA_TTL_MS.recommendations,
      preferredProvider,
      run: (p) => p.recommendations(subjectId, page, perPage),
    });
  }

  /**
   * NEVER cached: resolves fresh signed stream, download, and subtitle URLs just-in-time.
   */
  async getMediaBundle(params: {
    subjectId: string;
    detailPath: string;
    season?: number;
    episode?: number;
    preferredProvider?: ProviderKey;
  }): Promise<MediaResolutionBundle & { fallbackUsed: boolean }> {
    let usedFallback = false;
    const bundle = await this.executeWithFallback<MediaResolutionBundle>({
      routeKey: "media",
      preferredProvider: params.preferredProvider,
      shouldFallbackOnResult: (res) =>
        !res.hasResource && res.streams.length === 0 && res.downloads.length === 0,
      run: (p) =>
        p.media({
          subjectId: params.subjectId,
          detailPath: params.detailPath,
          season: params.season ?? 0,
          episode: params.episode ?? 0,
        }),
      attachMeta: (val, provider, fallbackUsed) => {
        usedFallback = fallbackUsed;
        return { ...val, provider };
      },
    });
    return { ...bundle, fallbackUsed: usedFallback };
  }

  /**
   * NEVER cached: resolves fresh subtitle tracks with CORS-enabled proxy URLs.
   */
  async getSubtitles(params: {
    subjectId: string;
    detailPath: string;
    season?: number;
    episode?: number;
    preferredProvider?: ProviderKey;
  }): Promise<SubtitleTrack[]> {
    return this.executeWithFallback({
      routeKey: "subtitles",
      preferredProvider: params.preferredProvider,
      run: (p) =>
        p.subtitles({
          subjectId: params.subjectId,
          detailPath: params.detailPath,
          season: params.season ?? 0,
          episode: params.episode ?? 0,
        }),
    });
  }

  async probeProviders(): Promise<Record<ProviderKey, ProviderHealthStatus>> {
    const [primary, fallback] = await Promise.all([
      this.providers.moviebox.healthcheck(),
      this.providers.jsmoviebox.healthcheck(),
    ]);
    return { moviebox: primary, jsmoviebox: fallback };
  }

  getDiagnostics(): {
    cache: CacheStats;
    circuits: Record<ProviderKey, CircuitSnapshot>;
  } {
    return {
      cache: this.cache.stats(),
      circuits: {
        moviebox: this.breakers.moviebox.snapshot(),
        jsmoviebox: this.breakers.jsmoviebox.snapshot(),
      },
    };
  }

  clearCache(): void {
    this.cache.clear();
  }
}

// Singleton shared across server routes in Node runtime
const globalForProvider = globalThis as unknown as {
  __chinnuverseProviderService?: MovieProviderService;
};

export function getMovieProviderService(): MovieProviderService {
  if (!globalForProvider.__chinnuverseProviderService) {
    globalForProvider.__chinnuverseProviderService = new MovieProviderService();
  }
  return globalForProvider.__chinnuverseProviderService;
}
