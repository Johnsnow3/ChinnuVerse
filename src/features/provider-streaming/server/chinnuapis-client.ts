import { z } from "zod";
import { getServerEnv } from "@/lib/env";
import { redactUrlForLog } from "@/lib/security/url-guard";
import {
  catalogShelfSchema,
  providerInfoSchema,
  providerStatusSchema,
  streamingEpisodeSchema,
  streamingMetaSchema,
  streamingPostSchema,
  upstreamStreamEntrySchema,
  type ChinnuApisProviderInfo,
  type ChinnuApisProviderStatus,
  type NormalizedStreamingServer,
  type NormalizedStreamingSubtitle,
  type StreamingCatalogShelf,
  type StreamingEpisodeItem,
  type StreamingPostItem,
  type StreamingProviderCapabilities,
  type StreamingProviderId,
  type StreamingTitleMeta,
} from "../types";
import {
  PROVIDER_CACHE_TTL_MS,
  getProviderRegistryEntry,
} from "./registry";
import {
  sanitizeRelayHeaders,
  signRelayPayload,
  validateUpstreamHttpsUrl,
} from "./stream-security";

export class ChinnuApisError extends Error {
  readonly code: string;
  readonly statusCode: number;
  readonly provider?: StreamingProviderId;
  readonly retryable: boolean;

  constructor(params: {
    message: string;
    code: string;
    statusCode: number;
    provider?: StreamingProviderId;
    retryable?: boolean;
  }) {
    super(params.message);
    this.name = "ChinnuApisError";
    this.code = params.code;
    this.statusCode = params.statusCode;
    this.provider = params.provider;
    this.retryable = Boolean(params.retryable);
  }
}

interface CacheBucket<T> {
  expiresAt: number;
  value: T;
}

const MAX_CACHE_ENTRIES = 400;
const MAX_CONCURRENT_UPSTREAM_PER_PROVIDER = 3;
const responseCache = new Map<string, CacheBucket<unknown>>();
const inFlightRequests = new Map<string, Promise<unknown>>();
const providerConcurrencyState = new Map<
  StreamingProviderId,
  { active: number; queue: Array<() => void> }
>();

async function acquireProviderSlot(
  provider: StreamingProviderId,
  signal?: AbortSignal
): Promise<() => void> {
  if (signal?.aborted) {
    throw new ChinnuApisError({
      message: "Request canceled.",
      code: "ABORTED",
      statusCode: 499,
      provider,
      retryable: false,
    });
  }

  let state = providerConcurrencyState.get(provider);
  if (!state) {
    state = { active: 0, queue: [] };
    providerConcurrencyState.set(provider, state);
  }

  if (state.active < MAX_CONCURRENT_UPSTREAM_PER_PROVIDER) {
    state.active += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      state!.active = Math.max(0, state!.active - 1);
      const next = state!.queue.shift();
      if (next) next();
    };
  }

  await new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      const idx = state!.queue.indexOf(grant);
      if (idx >= 0) state!.queue.splice(idx, 1);
      reject(
        new ChinnuApisError({
          message: "Request canceled.",
          code: "ABORTED",
          statusCode: 499,
          provider,
          retryable: false,
        })
      );
    };
    const grant = () => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    state!.queue.push(grant);
  });

  state.active += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    state!.active = Math.max(0, state!.active - 1);
    const next = state!.queue.shift();
    if (next) next();
  };
}

function scrubSecretText(text: string): string {
  const env = getServerEnv();
  const secret = env.CHINNUAPIS_API_KEY.trim();
  let safe = text;
  if (secret.length >= 4) {
    safe = safe.split(secret).join("[REDACTED]");
  }
  return safe;
}

function getCached<T>(key: string): T | null {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) {
    responseCache.delete(key);
    return null;
  }
  return entry.value as T;
}

function setCached<T>(key: string, value: T, ttlMs: number): void {
  if (ttlMs <= 0) return;
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(key, {
    value,
    expiresAt: Date.now() + ttlMs,
  });
}

export function resetChinnuApisCacheForTest(): void {
  responseCache.clear();
  inFlightRequests.clear();
}

export function buildChinnuApisOperationUrl(
  provider: StreamingProviderId,
  operation?: string,
  params?: Record<string, string | number | undefined>
): URL {
  const env = getServerEnv();
  const basePath = operation
    ? `/api/v1/providers/${encodeURIComponent(provider)}/${encodeURIComponent(operation)}`
    : `/api/v1/providers/${encodeURIComponent(provider)}`;
  const url = new URL(basePath, env.CHINNUAPIS_BASE_URL);

  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v === undefined || v === null) continue;
      const str = String(v);
      if (str.length === 0) continue;
      url.searchParams.set(k, str);
    }
  }
  return url;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function parseRetryAfterMs(headerVal: string | null): number {
  if (!headerVal) return 0;
  const secs = Number(headerVal);
  if (Number.isFinite(secs) && secs > 0) {
    return Math.min(3500, Math.round(secs * 1000));
  }
  return 0;
}

function parseReportedHeight(quality: string | number | undefined): number | null {
  if (typeof quality === "number" && Number.isFinite(quality) && quality > 0) {
    return Math.round(quality);
  }
  if (typeof quality === "string") {
    const match = quality.match(/(\d{3,4})/);
    if (match?.[1]) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n >= 144 && n <= 4320) return n;
    }
  }
  return null;
}

async function fetchChinnuApisJson(params: {
  url: URL;
  provider: StreamingProviderId;
  signal?: AbortSignal;
}): Promise<unknown> {
  const { url, provider, signal } = params;
  const env = getServerEnv();
  const registry = getProviderRegistryEntry(provider);
  const apiKey = env.CHINNUAPIS_API_KEY.trim();

  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (apiKey) {
    headers["X-API-Key"] = apiKey;
  }

  let lastError: ChinnuApisError | null = null;
  const attempts = Math.max(1, registry.maxRetries + 1);

  for (let attempt = 0; attempt < attempts; attempt++) {
    if (signal?.aborted) {
      throw new ChinnuApisError({
        message: "Request canceled.",
        code: "ABORTED",
        statusCode: 499,
        provider,
        retryable: false,
      });
    }

    const releaseSlot = await acquireProviderSlot(provider, signal);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), registry.timeoutMs);
    const onParentAbort = () => controller.abort();
    signal?.addEventListener("abort", onParentAbort, { once: true });

    try {
      const res = await fetch(url.toString(), {
        method: "GET",
        headers,
        cache: "no-store",
        signal: controller.signal,
      });

      const body = (await res.json().catch(() => null)) as {
        success?: boolean;
        error?: { code?: string; message?: string; statusCode?: number };
        [k: string]: unknown;
      } | null;

      if (!res.ok || body?.success === false) {
        const status = res.status || body?.error?.statusCode || 502;
        const code = body?.error?.code || `UPSTREAM_${status}`;
        const rawMsg =
          body?.error?.message || `Provider ${provider} returned HTTP ${status}`;
        const safeMsg =
          status === 401 || status === 403
            ? "Upstream provider authentication failed."
            : scrubSecretText(rawMsg);

        const retryable =
          status === 429 || status === 502 || status === 503 || status === 504;

        lastError = new ChinnuApisError({
          message: safeMsg,
          code,
          statusCode: status,
          provider,
          retryable,
        });

        if (retryable && attempt < attempts - 1) {
          const retryAfter = parseRetryAfterMs(res.headers.get("retry-after"));
          const backoffMs = retryAfter || 250 * Math.pow(2, attempt);
          await sleep(backoffMs, signal);
          continue;
        }
        throw lastError;
      }

      return body;
    } catch (err) {
      if (err instanceof ChinnuApisError) {
        throw err;
      }
      if (signal?.aborted) {
        throw new ChinnuApisError({
          message: "Request canceled.",
          code: "ABORTED",
          statusCode: 499,
          provider,
          retryable: false,
        });
      }
      const isTimeout = err instanceof DOMException && err.name === "AbortError";
      lastError = new ChinnuApisError({
        message: isTimeout
          ? `${registry.displayName} request timed out.`
          : scrubSecretText(
              err instanceof Error ? err.message : "Upstream request failed."
            ),
        code: isTimeout ? "UPSTREAM_TIMEOUT" : "UPSTREAM_NETWORK_ERROR",
        statusCode: isTimeout ? 504 : 502,
        provider,
        retryable: true,
      });
      if (attempt < attempts - 1) {
        await sleep(250 * Math.pow(2, attempt), signal);
        continue;
      }
      if (process.env.NODE_ENV !== "test") {
        console.warn(
          JSON.stringify({
            scope: "chinnuverse.provider-streaming",
            event: "upstream_failure",
            provider,
            url: redactUrlForLog(url.toString()),
            code: lastError.code,
            statusCode: lastError.statusCode,
          })
        );
      }
      throw lastError;
    } finally {
      releaseSlot();
      clearTimeout(timeout);
      signal?.removeEventListener("abort", onParentAbort);
    }
  }

  throw (
    lastError ??
    new ChinnuApisError({
      message: `${registry.displayName} is unavailable.`,
      code: "UPSTREAM_FAILED",
      statusCode: 502,
      provider,
    })
  );
}

async function runCachedOperation<T>(params: {
  cacheKey: string;
  ttlMs: number;
  loader: () => Promise<T>;
}): Promise<T> {
  const hit = getCached<T>(params.cacheKey);
  if (hit !== null) return hit;

  const existing = inFlightRequests.get(params.cacheKey);
  if (existing) {
    return existing as Promise<T>;
  }

  const promise = params
    .loader()
    .then((result) => {
      setCached(params.cacheKey, result, params.ttlMs);
      return result;
    })
    .finally(() => {
      inFlightRequests.delete(params.cacheKey);
    });

  inFlightRequests.set(params.cacheKey, promise);
  return promise;
}

export async function getStreamingProviderInfo(
  provider: StreamingProviderId,
  signal?: AbortSignal
): Promise<ChinnuApisProviderInfo> {
  return runCachedOperation({
    cacheKey: `info:${provider}`,
    ttlMs: PROVIDER_CACHE_TTL_MS.providerInfo,
    loader: async () => {
      const url = buildChinnuApisOperationUrl(provider);
      const raw = (await fetchChinnuApisJson({ url, provider, signal })) as {
        provider?: unknown;
      };
      const parsed = providerInfoSchema.safeParse(raw?.provider);
      if (!parsed.success) {
        throw new ChinnuApisError({
          message: "Malformed provider descriptor from ChinnuApis.",
          code: "MALFORMED_RESPONSE",
          statusCode: 502,
          provider,
        });
      }
      if (!parsed.data.enabled) {
        throw new ChinnuApisError({
          message: `${parsed.data.name} is currently disabled upstream.`,
          code: "PROVIDER_DISABLED",
          statusCode: 503,
          provider,
        });
      }
      return parsed.data;
    },
  });
}

async function assertCapabilitySupported(
  provider: StreamingProviderId,
  capability: keyof StreamingProviderCapabilities,
  signal?: AbortSignal
): Promise<ChinnuApisProviderInfo> {
  const info = await getStreamingProviderInfo(provider, signal);
  if (!info.capabilities[capability]) {
    throw new ChinnuApisError({
      message: `${info.name} does not support ${String(capability)}.`,
      code: "UNSUPPORTED_CAPABILITY",
      statusCode: 501,
      provider,
    });
  }
  return info;
}

export async function getStreamingProviderStatus(
  provider: StreamingProviderId,
  signal?: AbortSignal
): Promise<ChinnuApisProviderStatus> {
  return runCachedOperation({
    cacheKey: `status:${provider}`,
    ttlMs: PROVIDER_CACHE_TTL_MS.status,
    loader: async () => {
      const url = buildChinnuApisOperationUrl(provider, "status");
      const raw = (await fetchChinnuApisJson({ url, provider, signal })) as {
        status?: unknown;
      };
      const parsed = providerStatusSchema.safeParse(raw?.status);
      if (!parsed.success) {
        throw new ChinnuApisError({
          message: "Malformed provider status response from ChinnuApis.",
          code: "MALFORMED_RESPONSE",
          statusCode: 502,
          provider,
        });
      }
      return parsed.data;
    },
  });
}

export async function getStreamingProviderCatalog(
  provider: StreamingProviderId,
  signal?: AbortSignal
): Promise<StreamingCatalogShelf[]> {
  await assertCapabilitySupported(provider, "catalog", signal);
  return runCachedOperation({
    cacheKey: `catalog:${provider}`,
    ttlMs: PROVIDER_CACHE_TTL_MS.catalog,
    loader: async () => {
      const url = buildChinnuApisOperationUrl(provider, "catalog");
      const raw = (await fetchChinnuApisJson({ url, provider, signal })) as {
        data?: unknown;
      };
      const parsed = z.array(catalogShelfSchema).safeParse(raw?.data);
      if (!parsed.success) {
        throw new ChinnuApisError({
          message: "Malformed catalog shelves from ChinnuApis.",
          code: "MALFORMED_RESPONSE",
          statusCode: 502,
          provider,
        });
      }
      return parsed.data;
    },
  });
}

export async function getStreamingProviderPosts(params: {
  provider: StreamingProviderId;
  filter: string;
  page?: number;
  signal?: AbortSignal;
}): Promise<StreamingPostItem[]> {
  const page = Math.max(1, params.page ?? 1);
  await assertCapabilitySupported(params.provider, "posts", params.signal);
  return runCachedOperation({
    cacheKey: `posts:${params.provider}:${params.filter}:${page}`,
    ttlMs: PROVIDER_CACHE_TTL_MS.posts,
    loader: async () => {
      const url = buildChinnuApisOperationUrl(params.provider, "posts", {
        filter: params.filter,
        page,
      });
      const raw = (await fetchChinnuApisJson({
        url,
        provider: params.provider,
        signal: params.signal,
      })) as { data?: unknown };
      const parsed = z.array(streamingPostSchema).safeParse(raw?.data);
      if (!parsed.success) {
        throw new ChinnuApisError({
          message: "Malformed posts payload from ChinnuApis.",
          code: "MALFORMED_RESPONSE",
          statusCode: 502,
          provider: params.provider,
        });
      }
      return parsed.data;
    },
  });
}

export async function searchStreamingProvider(params: {
  provider: StreamingProviderId;
  query: string;
  page?: number;
  signal?: AbortSignal;
}): Promise<StreamingPostItem[]> {
  const q = params.query.trim();
  if (!q) return [];
  const page = Math.max(1, params.page ?? 1);
  await assertCapabilitySupported(params.provider, "search", params.signal);
  return runCachedOperation({
    cacheKey: `search:${params.provider}:${q.toLowerCase()}:${page}`,
    ttlMs: PROVIDER_CACHE_TTL_MS.search,
    loader: async () => {
      const url = buildChinnuApisOperationUrl(params.provider, "search", {
        q,
        page,
      });
      const raw = (await fetchChinnuApisJson({
        url,
        provider: params.provider,
        signal: params.signal,
      })) as { data?: unknown };
      const parsed = z.array(streamingPostSchema).safeParse(raw?.data);
      if (!parsed.success) {
        throw new ChinnuApisError({
          message: "Malformed search payload from ChinnuApis.",
          code: "MALFORMED_RESPONSE",
          statusCode: 502,
          provider: params.provider,
        });
      }
      return parsed.data;
    },
  });
}

export async function getStreamingTitleMeta(params: {
  provider: StreamingProviderId;
  link: string;
  signal?: AbortSignal;
}): Promise<StreamingTitleMeta> {
  const cleanLink = params.link.trim();
  if (!cleanLink) {
    throw new ChinnuApisError({
      message: "Missing title link identifier.",
      code: "INVALID_LINK",
      statusCode: 400,
      provider: params.provider,
    });
  }
  await assertCapabilitySupported(params.provider, "meta", params.signal);
  return runCachedOperation({
    cacheKey: `meta:${params.provider}:${cleanLink}`,
    ttlMs: PROVIDER_CACHE_TTL_MS.meta,
    loader: async () => {
      const url = buildChinnuApisOperationUrl(params.provider, "meta", {
        link: cleanLink,
      });
      const raw = (await fetchChinnuApisJson({
        url,
        provider: params.provider,
        signal: params.signal,
      })) as { data?: unknown };
      const parsed = streamingMetaSchema.safeParse(raw?.data);
      if (!parsed.success) {
        throw new ChinnuApisError({
          message: "Malformed title metadata from ChinnuApis.",
          code: "MALFORMED_RESPONSE",
          statusCode: 502,
          provider: params.provider,
        });
      }
      return parsed.data;
    },
  });
}

export async function getStreamingEpisodes(params: {
  provider: StreamingProviderId;
  episodesUrl: string;
  signal?: AbortSignal;
}): Promise<StreamingEpisodeItem[]> {
  const cleanUrl = params.episodesUrl.trim();
  if (!cleanUrl) {
    throw new ChinnuApisError({
      message: "Missing episodes link identifier.",
      code: "INVALID_EPISODES_URL",
      statusCode: 400,
      provider: params.provider,
    });
  }
  await assertCapabilitySupported(params.provider, "episodes", params.signal);
  return runCachedOperation({
    cacheKey: `episodes:${params.provider}:${cleanUrl}`,
    ttlMs: PROVIDER_CACHE_TTL_MS.episodes,
    loader: async () => {
      const url = buildChinnuApisOperationUrl(params.provider, "episodes", {
        url: cleanUrl,
      });
      const raw = (await fetchChinnuApisJson({
        url,
        provider: params.provider,
        signal: params.signal,
      })) as { data?: unknown };
      const parsed = z.array(streamingEpisodeSchema).safeParse(raw?.data);
      if (!parsed.success) {
        throw new ChinnuApisError({
          message: "Malformed episodes list from ChinnuApis.",
          code: "MALFORMED_RESPONSE",
          statusCode: 502,
          provider: params.provider,
        });
      }
      return parsed.data;
    },
  });
}

/**
 * Resolves fresh playback sources directly from ChinnuApis (never persisted in long-term cache).
 * Wraps upstream HTTPS links & subtitles inside server HMAC-signed same-origin URLs so
 * required Referer/Origin/User-Agent headers remain server-only and CORS stays clean.
 */
export async function resolveStreamingSources(params: {
  provider: StreamingProviderId;
  link: string;
  type?: string;
  download?: boolean;
  signal?: AbortSignal;
}): Promise<NormalizedStreamingServer[]> {
  const cleanLink = params.link.trim();
  if (!cleanLink) {
    throw new ChinnuApisError({
      message: "Missing stream link identifier.",
      code: "INVALID_STREAM_LINK",
      statusCode: 400,
      provider: params.provider,
    });
  }
  await assertCapabilitySupported(params.provider, "stream", params.signal);

  const url = buildChinnuApisOperationUrl(params.provider, "stream", {
    link: cleanLink,
    type: params.type || "movie",
    download: params.download ? "true" : "false",
  });

  const raw = (await fetchChinnuApisJson({
    url,
    provider: params.provider,
    signal: params.signal,
  })) as { data?: unknown };

  const parsed = z.array(upstreamStreamEntrySchema).safeParse(raw?.data);
  if (!parsed.success) {
    throw new ChinnuApisError({
      message: "Malformed stream sources payload from ChinnuApis.",
      code: "MALFORMED_RESPONSE",
      statusCode: 502,
      provider: params.provider,
    });
  }

  const normalized: NormalizedStreamingServer[] = [];

  for (let idx = 0; idx < parsed.data.length; idx++) {
    const entry = parsed.data[idx]!;
    const urlCheck = validateUpstreamHttpsUrl(entry.link);
    if (!urlCheck.valid || !urlCheck.url) {
      continue;
    }

    const relayHeaders = sanitizeRelayHeaders(entry.headers);
    const signedPlaybackToken = signRelayPayload({
      u: urlCheck.url.toString(),
      k: "m",
      h: relayHeaders,
    });

    const subtitles: NormalizedStreamingSubtitle[] = [];
    for (let sIdx = 0; sIdx < entry.subtitles.length; sIdx++) {
      const sub = entry.subtitles[sIdx]!;
      const subCheck = validateUpstreamHttpsUrl(sub.uri);
      if (!subCheck.valid || !subCheck.url) continue;

      const subToken = signRelayPayload({
        u: subCheck.url.toString(),
        k: "v",
      });
      const label = (sub.title || sub.language || `Track ${sIdx + 1}`).trim();
      const lang = (sub.language || label).trim();
      subtitles.push({
        id: `sub-${idx}-${sIdx}`,
        label,
        language: lang,
        sourceMimeType: sub.type || "application/x-subrip",
        vttBaseUrl: `/api/providers/streaming/subtitle?t=${encodeURIComponent(subToken)}`,
      });
    }

    const reportedQuality =
      entry.quality !== undefined ? String(entry.quality).trim() : "";

    normalized.push({
      id: `srv-${idx}-${entry.server.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      serverName: entry.server,
      streamType: entry.type || "m3u8",
      reportedQuality,
      reportedHeight: parseReportedHeight(entry.quality),
      playbackUrl: `/api/providers/streaming/hls?t=${encodeURIComponent(signedPlaybackToken)}`,
      subtitles,
    });
  }

  return normalized;
}
