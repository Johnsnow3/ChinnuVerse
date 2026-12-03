import type {
  LiveTvCataloguePayload,
  LiveTvChannel,
  LiveTvDrmConfig,
  LiveTvStreamResolution,
  LiveTvSyncDiagnostics,
} from "@/types/live-tv";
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
  if (!rawData || typeof rawData !== "object") return null;
  const obj = rawData as Record<string, unknown>;
  if (!Array.isArray(obj.channels)) return null;

  const rawChannels = obj.channels as Array<Record<string, unknown>>;
  const rawCategories = Array.isArray(obj.categories)
    ? obj.categories.filter((x): x is string => typeof x === "string")
    : [];
  const rawLanguages = Array.isArray(obj.languages)
    ? obj.languages.filter((x): x is string => typeof x === "string")
    : [];
  const rawProviderCount =
    typeof obj.count === "number" &&
    Number.isInteger(obj.count) &&
    obj.count >= 0
      ? obj.count
      : null;

  const byExactId = new Map<string, LiveTvChannel>();
  let rejectedCount = 0;
  let duplicateIdCount = 0;

  for (const item of rawChannels) {
    if (!item || typeof item !== "object") {
      rejectedCount += 1;
      continue;
    }
    const rawId = typeof item.id === "string" ? item.id : "";
    if (!rawId || !isValidLiveTvChannelId(rawId)) {
      rejectedCount += 1;
      continue;
    }

    const id = rawId.trim();
    if (byExactId.has(id)) {
      duplicateIdCount += 1;
      continue;
    }

    const rawName = typeof item.name === "string" ? item.name : "";
    const name = sanitizeLiveTvText(rawName, 140);
    if (!name) {
      rejectedCount += 1;
      continue;
    }

    const category =
      sanitizeLiveTvText(
        typeof item.category === "string" ? item.category : "General",
        64
      ) || "General";
    const language =
      sanitizeLiveTvText(
        typeof item.language === "string" ? item.language : "Multi",
        48
      ) || "Multi";
    const tags = Array.from(
      new Set(
        (Array.isArray(item.tags) ? item.tags : [])
          .filter((t): t is string => typeof t === "string")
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
      logoUrl: normalizeLiveTvImageUrl(
        typeof item.logo === "string" ? item.logo : null
      ),
      version: "v1",
      hasLiveIndicator: true,
      hasProviderEmbedRef: isSafeProviderWebRef(
        typeof item.embed === "string" ? item.embed : undefined
      ),
      hasProviderWatchRef: isSafeProviderWebRef(
        typeof item.watch === "string" ? item.watch : undefined
      ),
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
      ...rawCategories.map((x) => sanitizeLiveTvText(x, 64)).filter(Boolean),
      ...channels.map((c) => c.category).filter(Boolean),
    ])
  ).sort((a, b) => a.localeCompare(b));

  const languages = Array.from(
    new Set([
      ...rawLanguages.map((x) => sanitizeLiveTvText(x, 48)).filter(Boolean),
      ...channels.map((c) => c.language).filter(Boolean),
    ])
  ).sort((a, b) => a.localeCompare(b));

  const tags = Array.from(
    new Set(channels.flatMap((c) => c.tags))
  ).sort((a, b) => a.localeCompare(b));

  const providerCount = rawProviderCount;
  const fetchedCount = rawChannels.length;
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
  if (!rawData || typeof rawData !== "object") return null;
  const obj = rawData as Record<string, unknown>;
  if (typeof obj.id !== "string" || obj.id.trim().length === 0) return null;

  const rawSources = Array.isArray(obj.sources)
    ? obj.sources.filter((s): s is string => typeof s === "string")
    : [];
  const validSources: string[] = [];
  for (const src of rawSources) {
    const check = validateLiveTvMediaUrl(src);
    if (check.valid && check.url) {
      validSources.push(check.url.toString());
    }
  }

  let drm: LiveTvDrmConfig | null = null;
  const rawDrm =
    obj.drm && typeof obj.drm === "object"
      ? (obj.drm as Record<string, unknown>)
      : null;
  if (
    rawDrm &&
    typeof rawDrm.type === "string" &&
    typeof rawDrm.keyId === "string" &&
    typeof rawDrm.key === "string" &&
    rawDrm.type.toLowerCase() === "clearkey" &&
    isValidClearKeyHex(rawDrm.keyId) &&
    isValidClearKeyHex(rawDrm.key)
  ) {
    drm = {
      type: "clearkey",
      keyId: rawDrm.keyId.trim().toLowerCase(),
      key: rawDrm.key.trim().toLowerCase(),
    };
  }

  const chName =
    sanitizeLiveTvText(typeof obj.name === "string" ? obj.name : undefined, 140) ||
    channelId;
  const chCategory =
    sanitizeLiveTvText(
      typeof obj.category === "string" ? obj.category : undefined,
      64
    ) || undefined;
  const chLanguage =
    sanitizeLiveTvText(
      typeof obj.language === "string" ? obj.language : undefined,
      48
    ) || undefined;
  const chLogoUrl = normalizeLiveTvImageUrl(
    typeof obj.logo === "string" ? obj.logo : null
  );

  if (validSources.length === 0) {
    return {
      id: channelId,
      name: chName,
      category: chCategory,
      language: chLanguage,
      logoUrl: chLogoUrl,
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
    name: chName,
    category: chCategory,
    language: chLanguage,
    logoUrl: chLogoUrl,
    version: "v1",
    streamKind,
    sources: validSources,
    drm,
    servers: [],
    resolvedVia,
  };
}
