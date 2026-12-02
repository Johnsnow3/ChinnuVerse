import type {
  LiveTvCataloguePayload,
  LiveTvChannel,
  LiveTvDrmConfig,
  LiveTvStreamResolution,
  LiveTvSyncDiagnostics,
} from "@/types/live-tv";
import {
  v1ChannelResolverSchema,
  v1ChannelsResponseSchema,
} from "@/lib/live-tv/schemas";
import {
  isDashManifestUrl,
  isHlsManifestUrl,
  isValidClearKeyHex,
  isValidLiveTvChannelId,
  LIVE_TV_API_ORIGIN,
  normalizeLiveTvImageUrl,
  sanitizeLiveTvText,
  validateLiveTvMediaUrl,
} from "@/lib/live-tv/security";

function extractChannelPrefix(id: string): string {
  const m = id.match(/^([a-z0-9]+)-/i);
  return m?.[1]?.toLowerCase() ?? "numeric_or_other";
}

export function isSafeProviderWebRef(raw?: string | null): boolean {
  if (!raw || typeof raw !== "string") return false;
  try {
    const parsed = new URL(raw.trim(), LIVE_TV_API_ORIGIN);
    return (
      parsed.protocol === "https:" &&
      parsed.hostname.toLowerCase() === "livetgtv.lovable.app"
    );
  } catch {
    return false;
  }
}

const CLIENT_V1_CACHE_TTL_MS = 5 * 60_000;

interface BrowserV1Cache {
  payload: LiveTvCataloguePayload;
  cachedAt: number;
}

let browserV1MemoryCache: BrowserV1Cache | null = null;

export function getCachedBrowserV1Catalogue(): LiveTvCataloguePayload | null {
  if (!browserV1MemoryCache) return null;
  if (Date.now() - browserV1MemoryCache.cachedAt >= CLIENT_V1_CACHE_TTL_MS) {
    return null;
  }
  return browserV1MemoryCache.payload;
}

export function clearBrowserV1CatalogueCache(): void {
  browserV1MemoryCache = null;
}

export function getBrowserV1KnownChannelIds(): Set<string> | null {
  if (!browserV1MemoryCache) return null;
  return new Set(browserV1MemoryCache.payload.channels.map((c) => c.id));
}

export async function fetchAndNormalizeDirectV1Catalogue(
  signal?: AbortSignal
): Promise<LiveTvCataloguePayload | null> {
  const cached = getCachedBrowserV1Catalogue();
  if (cached) return cached;

  const res = await fetch(`${LIVE_TV_API_ORIGIN}/api/public/channels`, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal,
  });
  if (!res.ok) return null;

  const raw = await res.json().catch(() => null);
  const normalized = normalizeV1CatalogueResponse(raw, "browser");
  if (!normalized || normalized.channels.length === 0) return null;

  if (
    browserV1MemoryCache &&
    normalized.channels.length < browserV1MemoryCache.payload.channels.length * 0.5
  ) {
    return browserV1MemoryCache.payload;
  }

  browserV1MemoryCache = { payload: normalized, cachedAt: Date.now() };
  return normalized;
}

export function normalizeV1CatalogueResponse(
  rawData: unknown,
  source: "server" | "browser" = "server"
): LiveTvCataloguePayload | null {
  const parsed = v1ChannelsResponseSchema.safeParse(rawData);
  if (!parsed.success) return null;

  const byExactId = new Map<string, LiveTvChannel>();
  let rejectedCount = 0;
  let duplicateIdCount = 0;

  for (const item of parsed.data.channels) {
    if (!isValidLiveTvChannelId(item.id)) {
      rejectedCount += 1;
      continue;
    }

    const id = item.id.trim();
    if (byExactId.has(id)) {
      duplicateIdCount += 1;
      continue;
    }

    const name = sanitizeLiveTvText(item.name, 140);
    if (!name) {
      rejectedCount += 1;
      continue;
    }

    const category = sanitizeLiveTvText(item.category, 64) || "General";
    const language = sanitizeLiveTvText(item.language, 48) || "Multi";
    const tags = Array.from(
      new Set(
        (item.tags ?? [])
          .map((t) => sanitizeLiveTvText(t, 48))
          .filter(Boolean)
      )
    );

    byExactId.set(id, {
      id,
      name,
      category,
      language,
      tags,
      logoUrl: normalizeLiveTvImageUrl(item.logo),
      version: "v1",
      hasLiveIndicator: true,
      hasProviderEmbedRef: isSafeProviderWebRef(item.embed),
      hasProviderWatchRef: isSafeProviderWebRef(item.watch),
    });
  }

  const channels = Array.from(byExactId.values());
  const prefixCounts: Record<string, number> = {};
  for (const ch of channels) {
    const pref = extractChannelPrefix(ch.id);
    prefixCounts[pref] = (prefixCounts[pref] ?? 0) + 1;
  }

  const categories = Array.from(
    new Set([
      ...parsed.data.categories.map((x) => sanitizeLiveTvText(x, 64)).filter(Boolean),
      ...channels.map((c) => c.category).filter(Boolean),
    ])
  ).sort((a, b) => a.localeCompare(b));

  const languages = Array.from(
    new Set([
      ...parsed.data.languages.map((x) => sanitizeLiveTvText(x, 48)).filter(Boolean),
      ...channels.map((c) => c.language).filter(Boolean),
    ])
  ).sort((a, b) => a.localeCompare(b));

  const tags = Array.from(
    new Set(channels.flatMap((c) => c.tags))
  ).sort((a, b) => a.localeCompare(b));

  const providerCount =
    typeof parsed.data.count === "number" ? parsed.data.count : null;
  const fetchedCount = parsed.data.channels.length;
  const countMismatch =
    providerCount !== null && providerCount !== fetchedCount;

  const diagnostics: LiveTvSyncDiagnostics = {
    source,
    providerCount,
    fetchedCount,
    uniqueIdCount: channels.length,
    duplicateIdCount,
    rejectedCount,
    countMismatch,
    prefixCounts,
    lastSyncedAt: new Date().toISOString(),
    lastSyncError: null,
  };

  return {
    version: "v1",
    totalCount: channels.length,
    count: channels.length,
    filteredCount: channels.length,
    categories,
    languages,
    tags,
    channels,
    diagnostics,
  };
}

export function applyLiveTvCatalogFilters(
  catalogue: LiveTvCataloguePayload,
  filters: {
    category?: string;
    lang?: string;
    tag?: string;
    q?: string;
  }
): LiveTvCataloguePayload {
  const catLower = sanitizeLiveTvText(filters.category, 64).toLowerCase();
  const langLower = sanitizeLiveTvText(filters.lang, 48).toLowerCase();
  const tagLower = sanitizeLiveTvText(filters.tag, 48).toLowerCase();
  const qLower = sanitizeLiveTvText(filters.q, 80).toLowerCase();

  const filtered = catalogue.channels.filter((ch) => {
    if (catLower && catLower !== "all" && ch.category.toLowerCase() !== catLower) {
      return false;
    }
    if (langLower && langLower !== "all" && ch.language.toLowerCase() !== langLower) {
      return false;
    }
    if (
      tagLower &&
      tagLower !== "all" &&
      !ch.tags.some((t) => t.toLowerCase() === tagLower)
    ) {
      return false;
    }
    if (
      qLower &&
      !ch.name.toLowerCase().includes(qLower) &&
      !ch.id.toLowerCase().includes(qLower) &&
      !ch.category.toLowerCase().includes(qLower) &&
      !ch.language.toLowerCase().includes(qLower) &&
      !ch.tags.some((t) => t.toLowerCase().includes(qLower))
    ) {
      return false;
    }
    return true;
  });

  const isFiltered =
    Boolean(catLower && catLower !== "all") ||
    Boolean(langLower && langLower !== "all") ||
    Boolean(tagLower && tagLower !== "all") ||
    Boolean(qLower);

  return {
    ...catalogue,
    totalCount: catalogue.totalCount || catalogue.channels.length,
    count: isFiltered ? filtered.length : catalogue.channels.length,
    filteredCount: filtered.length,
    channels: filtered,
  };
}

/**
 * Merges two valid V1 catalogue snapshots keyed strictly by exact channel `id`.
 * Never deduplicates by name and prefers entries from `primary` when IDs overlap.
 */
export function mergeLiveTvCataloguesById(
  primary: LiveTvCataloguePayload,
  secondary: LiveTvCataloguePayload | null
): LiveTvCataloguePayload {
  if (!secondary || secondary.channels.length === 0) {
    return primary;
  }

  const byId = new Map<string, LiveTvChannel>();
  for (const ch of primary.channels) {
    byId.set(ch.id, ch);
  }
  for (const ch of secondary.channels) {
    if (!byId.has(ch.id)) {
      byId.set(ch.id, ch);
    }
  }

  const merged = Array.from(byId.values());
  const prefixCounts: Record<string, number> = {};
  for (const ch of merged) {
    const pref = extractChannelPrefix(ch.id);
    prefixCounts[pref] = (prefixCounts[pref] ?? 0) + 1;
  }

  const categories = Array.from(
    new Set([
      ...primary.categories,
      ...secondary.categories,
      ...merged.map((c) => c.category),
    ])
  ).sort((a, b) => a.localeCompare(b));

  const languages = Array.from(
    new Set([
      ...primary.languages,
      ...secondary.languages,
      ...merged.map((c) => c.language),
    ])
  ).sort((a, b) => a.localeCompare(b));

  const tags = Array.from(
    new Set([...primary.tags, ...secondary.tags, ...merged.flatMap((c) => c.tags)])
  ).sort((a, b) => a.localeCompare(b));

  return {
    version: "v1",
    totalCount: merged.length,
    count: merged.length,
    filteredCount: merged.length,
    categories,
    languages,
    tags,
    channels: merged,
    diagnostics: primary.diagnostics
      ? {
          ...primary.diagnostics,
          uniqueIdCount: merged.length,
          prefixCounts,
        }
      : undefined,
  };
}

export function normalizeV1StreamResolution(
  channelId: string,
  rawData: unknown,
  resolvedVia: "server" | "browser_direct" = "server"
): LiveTvStreamResolution | null {
  const parsed = v1ChannelResolverSchema.safeParse(rawData);
  if (!parsed.success) return null;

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
      id: channelId,
      name: sanitizeLiveTvText(parsed.data.name, 140) || channelId,
      category: sanitizeLiveTvText(parsed.data.category, 64) || undefined,
      language: sanitizeLiveTvText(parsed.data.language, 48) || undefined,
      logoUrl: normalizeLiveTvImageUrl(parsed.data.logo),
      version: "v1",
      streamKind: "unavailable",
      sources: [],
      drm: null,
      servers: [],
      resolvedVia,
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
    id: channelId,
    name: sanitizeLiveTvText(parsed.data.name, 140) || channelId,
    category: sanitizeLiveTvText(parsed.data.category, 64) || undefined,
    language: sanitizeLiveTvText(parsed.data.language, 48) || undefined,
    logoUrl: normalizeLiveTvImageUrl(parsed.data.logo),
    version: "v1",
    streamKind,
    sources: validSources,
    drm,
    servers: [],
    resolvedVia,
  };
}
