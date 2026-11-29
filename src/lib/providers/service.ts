import type { SupabaseClient } from "@supabase/supabase-js";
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
import { deduplicateCards } from "./normalizer";
import {
  getOtherProvider,
  getProviderPrioritySettings,
  recordProviderProbeResult,
} from "./priority-settings";

export interface ProviderServiceConfig {
  primary?: MovieProvider;
  fallback?: MovieProvider;
  providers?: Partial<Record<ProviderKey, MovieProvider>>;
  priorityResolver?: () => Promise<ProviderKey> | ProviderKey;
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
  private readonly priorityResolver: () => Promise<ProviderKey> | ProviderKey;
  private readonly cache: MetadataTtlCache;
  private readonly breakers: Record<ProviderKey, ProviderCircuitBreaker>;
  private readonly inFlight = new Map<string, Promise<unknown>>();

  constructor(config: ProviderServiceConfig = {}) {
    const needEnv =
      !(config.providers?.moviebox ?? config.primary) ||
      !(config.providers?.jsmoviebox ?? config.fallback);
    const env = needEnv ? getServerEnv() : null;
    this.providers = {
      moviebox:
        config.providers?.moviebox ??
        config.primary ??
        new MovieBoxProvider(
          env?.MOVIEBOX_API_BASE_URL || "https://movieboxapi.vercel.app"
        ),
      jsmoviebox:
        config.providers?.jsmoviebox ??
        config.fallback ??
        new JSMovieBoxProvider(
          env?.JSMOVIEBOX_API_BASE_URL || "https://jsmovieboxapi.vercel.app"
        ),
    };
    this.priorityResolver =
      config.priorityResolver ??
      (async () => (await getProviderPrioritySettings()).primaryProvider);
    this.cache = config.cache ?? new MetadataTtlCache(400);
    this.breakers = config.breakers ?? {
      moviebox: new ProviderCircuitBreaker("moviebox", 3, 30_000),
      jsmoviebox: new ProviderCircuitBreaker("jsmoviebox", 3, 30_000),
    };
  }

  private async resolveOrder(
    preferred?: ProviderKey
  ): Promise<[ProviderKey, ProviderKey]> {
    if (preferred) {
      return [preferred, getOtherProvider(preferred)];
    }
    const primary = await this.priorityResolver();
    return [primary, getOtherProvider(primary)];
  }

  async getPriorityOrder(): Promise<[ProviderKey, ProviderKey]> {
    return this.resolveOrder();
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
    const order = await this.resolveOrder(options.preferredProvider);
    const resolvedCacheKey = options.cacheKey
      ? `${order.join(">")}:${options.cacheKey}`
      : undefined;

    if (resolvedCacheKey && options.ttlMs && options.ttlMs > 0) {
      const cached = this.cache.get<T>(resolvedCacheKey);
      if (cached !== null) {
        return cached;
      }
      const existing = this.inFlight.get(resolvedCacheKey);
      if (existing) {
        return existing as Promise<T>;
      }
    }

    const workPromise = (async (): Promise<T> => {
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

          if (resolvedCacheKey && options.ttlMs && options.ttlMs > 0) {
            this.cache.set(resolvedCacheKey, finalResult, options.ttlMs);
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
    })();

    if (resolvedCacheKey && options.ttlMs && options.ttlMs > 0) {
      this.inFlight.set(resolvedCacheKey, workPromise);
      const cleanup = () => {
        if (this.inFlight.get(resolvedCacheKey) === workPromise) {
          this.inFlight.delete(resolvedCacheKey);
        }
      };
      workPromise.then(cleanup, cleanup);
    }

    return workPromise;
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

  /**
   * Aggregates recent/latest playable Indian movies across search & live feeds,
   * excluding adult/erotic entries and sorting newest releases first.
   */
  async getLatestIndianMovies(
    page = 1,
    perPage = 24
  ): Promise<{
    items: MovieCard[];
    hasMore: boolean;
  }> {
    const safePage = Math.max(1, page);
    const order = await this.resolveOrder();
    const cacheKey = `${order.join(">")}:indian-movies:${safePage}:${perPage}`;
    const cached = this.cache.get<{ items: MovieCard[]; hasMore: boolean }>(
      cacheKey
    );
    if (cached) return cached;

    const nowYear = new Date().getUTCFullYear();
    const queries = [
      `Bollywood ${nowYear}`,
      `Indian ${nowYear}`,
      `Bollywood ${nowYear - 1}`,
      `Indian ${nowYear - 1}`,
    ];

    const tasks: Array<Promise<unknown>> = queries.map((query) =>
      this.search({ query, subjectType: "MOVIES", page: safePage, perPage: 24 })
    );

    if (safePage === 1) {
      tasks.push(
        this.getHomepage(),
        this.getTrending(0, 36),
        this.getTrending(1, 36)
      );
    }

    const settled = await Promise.allSettled(tasks);
    const collected: MovieCard[] = [];
    let hasMore = false;

    for (let i = 0; i < settled.length; i++) {
      const res = settled[i]!;
      if (res.status !== "fulfilled" || !res.value) continue;
      if (i < queries.length) {
        const sr = res.value as SearchResultPage;
        collected.push(...sr.items);
        if (sr.hasMore) hasMore = true;
      } else if ("heroBanners" in (res.value as object)) {
        const hp = res.value as HomepagePayload;
        collected.push(
          ...hp.heroBanners,
          ...hp.sections.flatMap((s) => s.items)
        );
      } else if ("items" in (res.value as object)) {
        const tr = res.value as { items: MovieCard[] };
        collected.push(...tr.items);
      }
    }

    const deduped = deduplicateCards(collected, true).filter(
      (item) =>
        item.mediaType === "movie" &&
        item.hasResource &&
        /\bindia\b/i.test((item.country || "").trim())
    );

    const seenTitleYear = new Set<string>();
    const sorted = deduped
      .sort((a, b) => {
        const da = a.releaseDate || `${a.year ?? 0}-01-01`;
        const db = b.releaseDate || `${b.year ?? 0}-01-01`;
        const cmp = db.localeCompare(da);
        if (cmp !== 0) return cmp;
        return (b.rating ?? 0) - (a.rating ?? 0);
      })
      .filter((item) => {
        const baseTitle = item.title
          .replace(/\s*\[[^\]]*\]\s*/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .toLowerCase();
        const key = `${baseTitle}:${item.year ?? ""}`;
        if (seenTitleYear.has(key)) return false;
        seenTitleYear.add(key);
        return true;
      });

    const result = {
      items: sorted.slice(0, perPage),
      hasMore: hasMore || sorted.length > perPage,
    };

    if (result.items.length > 0) {
      this.cache.set(cacheKey, result, METADATA_TTL_MS.trending);
    }
    return result;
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

  async probeProvider(
    key: ProviderKey,
    adminClient?: SupabaseClient | null
  ): Promise<ProviderHealthStatus> {
    const status = await this.providers[key].healthcheck();
    if (status.healthy) {
      this.breakers[key].recordSuccess();
    }
    recordProviderEvent({
      requestId: makeRequestId(),
      provider: key,
      routeKey: "healthcheck",
      status: status.healthy ? "success" : "error",
      statusCode: status.statusCode,
      latencyMs: status.latencyMs ?? 0,
      fallbackUsed: false,
      cacheHit: false,
      error: status.error,
    });
    await recordProviderProbeResult(status, {
      circuitState: this.breakers[key].snapshot().state,
      adminClient,
    });
    return status;
  }

  async probeProviders(
    adminClient?: SupabaseClient | null
  ): Promise<Record<ProviderKey, ProviderHealthStatus>> {
    const [moviebox, jsmoviebox] = await Promise.all([
      this.probeProvider("moviebox", adminClient),
      this.probeProvider("jsmoviebox", adminClient),
    ]);
    return { moviebox, jsmoviebox };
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
