import type {
  StreamingProviderId,
  StreamingProviderRegistryEntry,
} from "../types";

export const STREAMING_PROVIDER_REGISTRY: Record<
  StreamingProviderId,
  StreamingProviderRegistryEntry
> = {
  NetflixMirror: {
    providerId: "NetflixMirror",
    slug: "NetflixMirror",
    displayName: "Netflix",
    tagline: "Movies, Series & Originals",
    brandAccentHex: "#E50914",
    brandTintClass: "from-[#E50914]/25 via-charcoal to-charcoal",
    cardAspect: "poster",
    timeoutMs: 12_000,
    maxRetries: 2,
    iconFallback:
      "https://cdn.jsdelivr.net/gh/Zenda-Cross/vega-providers@main/assets/netflixMirror.webp",
  },
  DisneyMirror: {
    providerId: "DisneyMirror",
    slug: "DisneyMirror",
    displayName: "Disney+",
    tagline: "Disney, Pixar, Marvel & Specials",
    brandAccentHex: "#1E88E5",
    brandTintClass: "from-[#1E88E5]/25 via-charcoal to-charcoal",
    cardAspect: "poster",
    timeoutMs: 12_000,
    maxRetries: 2,
    iconFallback:
      "https://cdn.jsdelivr.net/gh/Zenda-Cross/vega-providers@main/assets/disneyMirror.webp",
  },
  PrimeMirror: {
    providerId: "PrimeMirror",
    slug: "PrimeMirror",
    displayName: "Prime Video",
    tagline: "Amazon Originals & Blockbusters",
    brandAccentHex: "#00A8E1",
    brandTintClass: "from-[#00A8E1]/25 via-charcoal to-charcoal",
    cardAspect: "landscape",
    timeoutMs: 12_000,
    maxRetries: 2,
    iconFallback:
      "https://cdn.jsdelivr.net/gh/Zenda-Cross/vega-providers@main/assets/primeMirror.webp",
  },
};

const ALIAS_MAP = new Map<string, StreamingProviderId>([
  ["netflixmirror", "NetflixMirror"],
  ["netflix", "NetflixMirror"],
  ["disneymirror", "DisneyMirror"],
  ["disney", "DisneyMirror"],
  ["disney+", "DisneyMirror"],
  ["primemirror", "PrimeMirror"],
  ["prime", "PrimeMirror"],
  ["primevideo", "PrimeMirror"],
]);

/**
 * Strictly validates an untrusted provider parameter against the allowlisted trio.
 * Returns exact canonical ChinnuApis mixed-case path identifier or null.
 */
export function resolveAllowedProviderId(
  rawProvider: string | undefined | null
): StreamingProviderId | null {
  if (!rawProvider || typeof rawProvider !== "string") return null;
  const normalized = rawProvider.trim().toLowerCase();
  return ALIAS_MAP.get(normalized) ?? null;
}

export function getProviderRegistryEntry(
  providerId: StreamingProviderId
): StreamingProviderRegistryEntry {
  return STREAMING_PROVIDER_REGISTRY[providerId];
}

export function listRegisteredProviders(): StreamingProviderRegistryEntry[] {
  return [
    STREAMING_PROVIDER_REGISTRY.NetflixMirror,
    STREAMING_PROVIDER_REGISTRY.DisneyMirror,
    STREAMING_PROVIDER_REGISTRY.PrimeMirror,
  ];
}

/**
 * Cache TTL policy per ChinnuApis operation in milliseconds.
 * Signed `/stream` results are deliberately NEVER long-lived cached.
 */
export const PROVIDER_CACHE_TTL_MS = {
  providerInfo: 5 * 60_000,
  status: 60_000,
  catalog: 4 * 60_000,
  posts: 3 * 60_000,
  search: 90_000,
  meta: 10 * 60_000,
  episodes: 3 * 60_000,
} as const;
