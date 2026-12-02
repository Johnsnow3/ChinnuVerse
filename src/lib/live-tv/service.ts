import dns from "node:dns";
import type {
  LiveTvApiVersion,
  LiveTvCataloguePayload,
  LiveTvChannel,
  LiveTvDrmConfig,
  LiveTvGuidePayload,
  LiveTvGuideProgramme,
  LiveTvServer,
  LiveTvStreamResolution,
} from "@/types/live-tv";
import {
  v1ChannelResolverSchema,
  v1ChannelsResponseSchema,
  v1GuideResponseSchema,
  v2ChannelResolverSchema,
  v2ChannelsResponseSchema,
} from "./schemas";
import {
  isDashManifestUrl,
  isHlsManifestUrl,
  isValidClearKeyHex,
  isValidLiveTvChannelId,
  LIVE_TV_API_ORIGIN,
  normalizeLiveTvImageUrl,
  sanitizeLiveTvText,
  validateLiveTvMediaUrl,
} from "./security";

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const CATALOGUE_TTL_MS = 5 * 60_000;
const GUIDE_TTL_MS = 30_000;
const MAX_CACHE_ENTRIES = 120;

export type LiveTvErrorCode =
  | "BAD_CHANNEL_ID"
  | "NOT_FOUND"
  | "RATE_LIMITED"
  | "UPSTREAM_UNAVAILABLE"
  | "INVALID_RESPONSE"
  | "TIMEOUT";

export class LiveTvUpstreamError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly code: LiveTvErrorCode
  ) {
    super(message);
    this.name = "LiveTvUpstreamError";
  }
}

export interface LiveTvServiceOptions {
  fetchImpl?: typeof fetch;
  baseUrl?: string;
}

export class LiveTvService {
  private readonly fetchImpl: typeof fetch;
  private readonly baseUrl: string;
  private readonly cache = new Map<string, CacheEntry<unknown>>();
  private readonly inFlight = new Map<string, Promise<unknown>>();

  constructor(options: LiveTvServiceOptions = {}) {
    try {
      dns.setDefaultResultOrder("ipv4first");
    } catch {
      // Ignore if running in restricted runtime without node:dns support
    }
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.baseUrl = (options.baseUrl ?? LIVE_TV_API_ORIGIN).replace(/\/+$/, "");
  }

  clearCache(): void {
    this.cache.clear();
  }

  private getCached<T>(key: string): T | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() >= entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    return entry.value as T;
  }

  private setCached<T>(key: string, value: T, ttlMs: number): void {
    if (ttlMs <= 0) return;
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) this.cache.delete(oldestKey);
    }
    this.cache.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  private async fetchUpstreamJson(
    pathname: string,
    query?: Record<string, string | undefined>,
    timeoutMs = 10_000
  ): Promise<{ status: number; data: unknown }> {
    const url = new URL(`${this.baseUrl}${pathname}`);
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== "") {
          url.searchParams.set(k, v);
        }
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await this.fetchImpl(url.toString(), {
        method: "GET",
        redirect: "manual",
        cache: "no-store",
        signal: controller.signal,
        headers: {
          Accept: "application/json",
          "User-Agent": "ChinnuVerse-LiveTV/1.0",
        },
      });

      if (res.status >= 300 && res.status < 400) {
        await res.body?.cancel().catch(() => {});
        throw new LiveTvUpstreamError(
          "Unexpected redirect from Live TV upstream API.",
          502,
          "UPSTREAM_UNAVAILABLE"
        );
      }

      if (res.status === 400) {
        await res.body?.cancel().catch(() => {});
        throw new LiveTvUpstreamError(
          "Invalid Live TV channel identifier.",
          400,
          "BAD_CHANNEL_ID"
        );
      }
      if (res.status === 404) {
        await res.body?.cancel().catch(() => {});
        throw new LiveTvUpstreamError(
          "Channel or active stream could not be found.",
          404,
          "NOT_FOUND"
        );
      }
      if (res.status === 429) {
        await res.body?.cancel().catch(() => {});
        throw new LiveTvUpstreamError(
          "Live TV upstream API rate limit reached. Please retry shortly.",
          429,
          "RATE_LIMITED"
        );
      }
      if (res.status >= 500) {
        await res.body?.cancel().catch(() => {});
        throw new LiveTvUpstreamError(
          "Live TV upstream provider is temporarily unavailable.",
          502,
          "UPSTREAM_UNAVAILABLE"
        );
      }
      if (!res.ok) {
        await res.body?.cancel().catch(() => {});
        throw new LiveTvUpstreamError(
          `Unexpected upstream response (HTTP ${res.status}).`,
          502,
          "UPSTREAM_UNAVAILABLE"
        );
      }

      const ct = (res.headers.get("content-type") || "").toLowerCase();
      if (ct && !ct.includes("application/json") && !ct.includes("text/json")) {
        await res.body?.cancel().catch(() => {});
        throw new LiveTvUpstreamError(
          "Upstream returned non-JSON response.",
          502,
          "INVALID_RESPONSE"
        );
      }

      const data = await res.json();
      return { status: res.status, data };
    } catch (err) {
      if (err instanceof LiveTvUpstreamError) throw err;
      if (err instanceof Error && err.name === "AbortError") {
        throw new LiveTvUpstreamError(
          "Live TV upstream request timed out.",
          504,
          "TIMEOUT"
        );
      }
      throw new LiveTvUpstreamError(
        "Unable to reach Live TV service.",
        502,
        "UPSTREAM_UNAVAILABLE"
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async getCatalogue(params: {
    version: LiveTvApiVersion;
    category?: string;
    lang?: string;
    q?: string;
  }): Promise<LiveTvCataloguePayload> {
    const version: LiveTvApiVersion = params.version === "v2" ? "v2" : "v1";
    const category = sanitizeLiveTvText(params.category, 64);
    const lang = sanitizeLiveTvText(params.lang, 64);
    const q = sanitizeLiveTvText(params.q, 80);

    if (version === "v2") {
      // Cache full V2 list for 5 min when unfiltered or per normalized query
      const cacheKey = `cat:v2:q=${q.toLowerCase()}`;
      const cached = this.getCached<LiveTvCataloguePayload>(cacheKey);
      if (cached) return cached;

      const existing = this.inFlight.get(cacheKey);
      if (existing) return existing as Promise<LiveTvCataloguePayload>;

      const work = (async (): Promise<LiveTvCataloguePayload> => {
        const { data } = await this.fetchUpstreamJson(
          "/api/public/v2/channels",
          { q: q || undefined },
          10_000
        );
        const parsed = v2ChannelsResponseSchema.safeParse(data);
        if (!parsed.success) {
          throw new LiveTvUpstreamError(
            "Invalid V2 Live TV channel list schema.",
            502,
            "INVALID_RESPONSE"
          );
        }

        const channels: LiveTvChannel[] = parsed.data.channels
          .filter((c) => isValidLiveTvChannelId(c.id))
          .map((c) => ({
            id: c.id.trim(),
            name: sanitizeLiveTvText(c.name, 120) || "Untitled Channel",
            category: sanitizeLiveTvText(c.category, 64) || "24/7 Live",
            language: sanitizeLiveTvText(c.language, 48) || "Multi",
            tags: [],
            logoUrl: normalizeLiveTvImageUrl(c.logo),
            version: "v2",
            hasLiveIndicator: true,
          }));

        const categories = Array.from(
          new Set(channels.map((c) => c.category).filter(Boolean))
        ).sort((a, b) => a.localeCompare(b));
        const languages = Array.from(
          new Set(channels.map((c) => c.language).filter(Boolean))
        ).sort((a, b) => a.localeCompare(b));

        const catLower = category.toLowerCase();
        const langLower = lang.toLowerCase();
        const filtered = channels.filter((ch) => {
          if (catLower && catLower !== "all" && ch.category.toLowerCase() !== catLower) {
            return false;
          }
          if (langLower && langLower !== "all" && ch.language.toLowerCase() !== langLower) {
            return false;
          }
          return true;
        });

        const payload: LiveTvCataloguePayload = {
          version: "v2",
          count: filtered.length,
          categories,
          languages,
          channels: filtered,
        };
        this.setCached(cacheKey, payload, CATALOGUE_TTL_MS);
        return payload;
      })();

      this.inFlight.set(cacheKey, work);
      try {
        return await work;
      } finally {
        if (this.inFlight.get(cacheKey) === work) {
          this.inFlight.delete(cacheKey);
        }
      }
    }

    // V1 Catalogue (uses base unfiltered list cached 5 min, then filters locally cleanly
    // OR passes params cleanly while keeping full API categories/languages lists intact)
    const baseCacheKey = "cat:v1:all";
    let basePayload = this.getCached<LiveTvCataloguePayload>(baseCacheKey);

    if (!basePayload) {
      const existing = this.inFlight.get(baseCacheKey);
      if (existing) {
        basePayload = await (existing as Promise<LiveTvCataloguePayload>);
      } else {
        const work = (async (): Promise<LiveTvCataloguePayload> => {
          const { data } = await this.fetchUpstreamJson(
            "/api/public/channels",
            undefined,
            15_000
          );
          const parsed = v1ChannelsResponseSchema.safeParse(data);
          if (!parsed.success) {
            throw new LiveTvUpstreamError(
              "Invalid V1 Live TV channel list schema.",
              502,
              "INVALID_RESPONSE"
            );
          }

          const channels: LiveTvChannel[] = parsed.data.channels
            .filter((c) => isValidLiveTvChannelId(c.id))
            .map((c) => {
              const id = c.id.trim();
              return {
                id,
                name: sanitizeLiveTvText(c.name, 120) || "Untitled Channel",
                category: sanitizeLiveTvText(c.category, 64) || "General",
                language: sanitizeLiveTvText(c.language, 48) || "Multi",
                tags: (c.tags ?? [])
                  .map((t) => sanitizeLiveTvText(t, 40))
                  .filter(Boolean),
                logoUrl: normalizeLiveTvImageUrl(c.logo),
                version: "v1",
                hasLiveIndicator: true,
              };
            });

          const categories = (
            parsed.data.categories.length > 0
              ? parsed.data.categories
              : Array.from(new Set(channels.map((c) => c.category)))
          )
            .map((x) => sanitizeLiveTvText(x, 64))
            .filter(Boolean)
            .sort((a, b) => a.localeCompare(b));

          const languages = (
            parsed.data.languages.length > 0
              ? parsed.data.languages
              : Array.from(new Set(channels.map((c) => c.language)))
          )
            .map((x) => sanitizeLiveTvText(x, 48))
            .filter(Boolean)
            .sort((a, b) => a.localeCompare(b));

          const full: LiveTvCataloguePayload = {
            version: "v1",
            count: parsed.data.count ?? channels.length,
            categories,
            languages,
            channels,
          };
          this.setCached(baseCacheKey, full, CATALOGUE_TTL_MS);
          return full;
        })();

        this.inFlight.set(baseCacheKey, work);
        try {
          basePayload = await work;
        } finally {
          if (this.inFlight.get(baseCacheKey) === work) {
            this.inFlight.delete(baseCacheKey);
          }
        }
      }
    }

    const qLower = q.toLowerCase();
    const catLower = category.toLowerCase();
    const langLower = lang.toLowerCase();

    const filtered = basePayload.channels.filter((ch) => {
      if (catLower && catLower !== "all" && ch.category.toLowerCase() !== catLower) {
        return false;
      }
      if (langLower && langLower !== "all" && ch.language.toLowerCase() !== langLower) {
        return false;
      }
      if (
        qLower &&
        !ch.name.toLowerCase().includes(qLower) &&
        !ch.category.toLowerCase().includes(qLower) &&
        !ch.language.toLowerCase().includes(qLower)
      ) {
        return false;
      }
      return true;
    });

    return {
      version: "v1",
      count: filtered.length,
      categories: basePayload.categories,
      languages: basePayload.languages,
      channels: filtered,
    };
  }

  /**
   * NEVER cached: resolves fresh short-lived signed URLs and memory-only DRM config.
   */
  async resolveChannel(
    rawId: string,
    version: LiveTvApiVersion = "v1"
  ): Promise<LiveTvStreamResolution> {
    if (!isValidLiveTvChannelId(rawId)) {
      throw new LiveTvUpstreamError(
        "Invalid channel identifier.",
        400,
        "BAD_CHANNEL_ID"
      );
    }
    const id = rawId.trim();

    if (version === "v2") {
      const { data } = await this.fetchUpstreamJson(
        `/api/public/v2/channels/${encodeURIComponent(id)}`,
        undefined,
        8_000
      );
      const parsed = v2ChannelResolverSchema.safeParse(data);
      if (!parsed.success) {
        throw new LiveTvUpstreamError(
          "Invalid V2 channel resolver schema.",
          502,
          "INVALID_RESPONSE"
        );
      }

      const validServers: LiveTvServer[] = [];
      for (const s of parsed.data.servers) {
        const urlCheck = validateLiveTvMediaUrl(s.playable);
        if (urlCheck.valid && urlCheck.url) {
          validServers.push({
            key: sanitizeLiveTvText(s.key, 32),
            label: sanitizeLiveTvText(s.label, 48) || "Server",
            type: "hls",
            playableUrl: urlCheck.url.toString(),
          });
        }
      }

      if (validServers.length === 0) {
        return {
          id,
          name: sanitizeLiveTvText(parsed.data.name, 120) || id,
          version: "v2",
          streamKind: "unavailable",
          sources: [],
          drm: null,
          servers: [],
          unavailableReason:
            parsed.data.servers.length > 0
              ? "unallowlisted_source"
              : "no_active_server",
        };
      }

      return {
        id,
        name: sanitizeLiveTvText(parsed.data.name, 120) || id,
        version: "v2",
        streamKind: "hls",
        sources: [],
        drm: null,
        servers: validServers,
      };
    }

    // V1 Resolver
    const { data } = await this.fetchUpstreamJson(
      `/api/public/channels/${encodeURIComponent(id)}`,
      undefined,
      8_000
    );
    const parsed = v1ChannelResolverSchema.safeParse(data);
    if (!parsed.success) {
      throw new LiveTvUpstreamError(
        "Invalid V1 channel resolver schema.",
        502,
        "INVALID_RESPONSE"
      );
    }

    const rawSources = parsed.data.sources ?? [];
    const validSources: string[] = [];
    for (const src of rawSources) {
      const check = validateLiveTvMediaUrl(src);
      if (check.valid && check.url) {
        validSources.push(check.url.toString());
      }
    }

    let drm: LiveTvDrmConfig | null = null;
    if (
      parsed.data.drm &&
      parsed.data.drm.type.toLowerCase() === "clearkey" &&
      isValidClearKeyHex(parsed.data.drm.keyId) &&
      isValidClearKeyHex(parsed.data.drm.key)
    ) {
      drm = {
        type: "clearkey",
        keyId: parsed.data.drm.keyId.trim().toLowerCase(),
        key: parsed.data.drm.key.trim().toLowerCase(),
      };
    }

    if (validSources.length === 0) {
      return {
        id,
        name: sanitizeLiveTvText(parsed.data.name, 120) || id,
        category: sanitizeLiveTvText(parsed.data.category, 64) || undefined,
        language: sanitizeLiveTvText(parsed.data.language, 48) || undefined,
        logoUrl: normalizeLiveTvImageUrl(parsed.data.logo),
        version: "v1",
        streamKind: "unavailable",
        sources: [],
        drm: null,
        servers: [],
        unavailableReason:
          rawSources.length > 0 ? "unallowlisted_source" : "no_public_stream",
      };
    }

    const primaryUrl = validSources[0]!;
    const streamKind = isDashManifestUrl(primaryUrl)
      ? "dash"
      : isHlsManifestUrl(primaryUrl)
        ? "hls"
        : drm
          ? "dash"
          : "hls";

    return {
      id,
      name: sanitizeLiveTvText(parsed.data.name, 120) || id,
      category: sanitizeLiveTvText(parsed.data.category, 64) || undefined,
      language: sanitizeLiveTvText(parsed.data.language, 48) || undefined,
      logoUrl: normalizeLiveTvImageUrl(parsed.data.logo),
      version: "v1",
      streamKind,
      sources: validSources,
      drm,
      servers: [],
    };
  }

  /**
   * Resolves V1 programme guide cleanly. Never passes V2 IDs or fabricates schedules.
   */
  async getGuide(
    rawId: string,
    version: LiveTvApiVersion = "v1"
  ): Promise<LiveTvGuidePayload> {
    if (!isValidLiveTvChannelId(rawId)) {
      throw new LiveTvUpstreamError(
        "Invalid channel identifier.",
        400,
        "BAD_CHANNEL_ID"
      );
    }
    const id = rawId.trim();

    if (version !== "v1") {
      return {
        channelId: id,
        status: "unsupported",
        nowPlaying: null,
        upNext: null,
        upcoming: [],
        guide: [],
        message: "Programme guide is only available for supported V1 channels.",
      };
    }

    const cacheKey = `guide:v1:${id}`;
    const cached = this.getCached<LiveTvGuidePayload>(cacheKey);
    if (cached) return cached;

    try {
      const { data } = await this.fetchUpstreamJson(
        `/api/public/guide/${encodeURIComponent(id)}`,
        undefined,
        6_000
      );
      const parsed = v1GuideResponseSchema.safeParse(data);
      if (!parsed.success) {
        return {
          channelId: id,
          status: "unavailable",
          nowPlaying: null,
          upNext: null,
          upcoming: [],
          guide: [],
          message: "Programme guide data could not be validated.",
        };
      }

      const mapItem = (
        item?: {
          title: string;
          start: number;
          stop: number;
          startTime?: string;
          stopTime?: string;
          desc?: string | null;
          category?: string | null;
          image?: string | null;
        } | null
      ): LiveTvGuideProgramme | null => {
        if (!item) return null;
        return {
          title: sanitizeLiveTvText(item.title, 160),
          start: item.start,
          stop: item.stop,
          startTime: sanitizeLiveTvText(item.startTime, 48) || undefined,
          stopTime: sanitizeLiveTvText(item.stopTime, 48) || undefined,
          description: sanitizeLiveTvText(item.desc, 400) || undefined,
          category: sanitizeLiveTvText(item.category, 64) || undefined,
          imageUrl: normalizeLiveTvImageUrl(item.image),
        };
      };

      const nowPlaying = mapItem(parsed.data.nowPlaying);
      const upNext = mapItem(parsed.data.upNext);
      const upcoming = parsed.data.upcoming
        .map((x) => mapItem(x))
        .filter((x): x is LiveTvGuideProgramme => x !== null);
      const guide = parsed.data.guide
        .map((x) => mapItem(x))
        .filter((x): x is LiveTvGuideProgramme => x !== null);

      const hasAny = Boolean(
        nowPlaying || upNext || upcoming.length > 0 || guide.length > 0
      );

      const payload: LiveTvGuidePayload = {
        channelId: id,
        status: hasAny ? "available" : "empty",
        nowPlaying,
        upNext,
        upcoming,
        guide,
        message: hasAny
          ? undefined
          : "No upcoming schedule published for this channel right now.",
      };
      this.setCached(cacheKey, payload, GUIDE_TTL_MS);
      return payload;
    } catch (err) {
      if (err instanceof LiveTvUpstreamError && err.code === "BAD_CHANNEL_ID") {
        const unsupported: LiveTvGuidePayload = {
          channelId: id,
          status: "unsupported",
          nowPlaying: null,
          upNext: null,
          upcoming: [],
          guide: [],
          message: "Programme guide is not published for this channel ID.",
        };
        this.setCached(cacheKey, unsupported, GUIDE_TTL_MS);
        return unsupported;
      }

      return {
        channelId: id,
        status: "unavailable",
        nowPlaying: null,
        upNext: null,
        upcoming: [],
        guide: [],
        message: "Programme guide is temporarily unavailable from the upstream service.",
      };
    }
  }
}

const globalForLiveTv = globalThis as unknown as {
  __chinnuverseLiveTvService?: LiveTvService;
};

export function getLiveTvService(): LiveTvService {
  if (!globalForLiveTv.__chinnuverseLiveTvService) {
    globalForLiveTv.__chinnuverseLiveTvService = new LiveTvService();
  }
  return globalForLiveTv.__chinnuverseLiveTvService;
}
