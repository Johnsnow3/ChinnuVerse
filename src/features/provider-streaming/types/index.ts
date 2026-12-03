import { z } from "zod";

export const STREAMING_PROVIDER_IDS = [
  "NetflixMirror",
  "DisneyMirror",
  "PrimeMirror",
] as const;

export type StreamingProviderId = (typeof STREAMING_PROVIDER_IDS)[number];

export const providerCapabilitiesSchema = z
  .object({
    catalog: z.boolean().default(false),
    genres: z.boolean().default(false),
    posts: z.boolean().default(false),
    search: z.boolean().default(false),
    meta: z.boolean().default(false),
    episodes: z.boolean().default(false),
    stream: z.boolean().default(false),
    settings: z.boolean().default(false),
    settingsAction: z.boolean().default(false),
    dynamicCatalog: z.boolean().default(false),
    requiresWebView: z.string().optional().default("none"),
    supportsDrmMetadata: z.boolean().default(false),
  })
  .passthrough();

export type StreamingProviderCapabilities = z.infer<
  typeof providerCapabilitiesSchema
>;

export const providerInfoSchema = z.object({
  id: z.string(),
  name: z.string(),
  version: z.string().default("1.0"),
  category: z.string().optional().default("global"),
  enabled: z.boolean().default(true),
  adult: z.boolean().optional().default(false),
  icon: z.string().optional(),
  hasSettings: z.boolean().optional().default(false),
  modules: z.array(z.string()).default([]),
  capabilities: providerCapabilitiesSchema,
  status: z.string().default("untested"),
  lastTestedAt: z.string().nullable().optional().default(null),
  limitations: z.array(z.string()).optional().default([]),
});

export type ChinnuApisProviderInfo = z.infer<typeof providerInfoSchema>;

export const providerStatusSchema = z.object({
  id: z.string(),
  name: z.string(),
  version: z.string().optional(),
  enabled: z.boolean().default(true),
  modules: z.array(z.string()).optional().default([]),
  capabilities: providerCapabilitiesSchema.optional(),
  limitations: z.array(z.string()).optional().default([]),
  status: z.string().default("untested"),
  lastTestedAt: z.string().nullable().optional().default(null),
  lastOperation: z.string().nullable().optional().default(null),
  lastLatencyMs: z.number().nullable().optional().default(null),
  lastErrorCode: z.string().nullable().optional().default(null),
  lastErrorMessage: z.string().nullable().optional().default(null),
});

export type ChinnuApisProviderStatus = z.infer<typeof providerStatusSchema>;

export const catalogShelfSchema = z.object({
  title: z.string().min(1),
  filter: z.string(),
});

export type StreamingCatalogShelf = z.infer<typeof catalogShelfSchema>;

export const streamingPostSchema = z.object({
  title: z.string().min(1),
  link: z.string().min(1),
  image: z.string().optional().default(""),
  aspectRatio: z.number().optional(),
  recentlyAdded: z.boolean().optional(),
  badge: z.string().optional(),
});

export type StreamingPostItem = z.infer<typeof streamingPostSchema>;

export const directLinkSchema = z.object({
  title: z.string().optional().default(""),
  link: z.string().min(1),
  type: z.string().optional(),
});

export const linkListEntrySchema = z.object({
  title: z.string().min(1),
  episodesLink: z.string().optional(),
  directLinks: z.array(directLinkSchema).optional(),
});

export const streamingMetaSchema = z.object({
  title: z.string().min(1),
  synopsis: z.string().optional().default(""),
  image: z.string().optional().default(""),
  poster: z.string().optional(),
  imdbId: z.string().optional().default(""),
  type: z.string().optional().default(""),
  cast: z.array(z.string()).optional().default([]),
  tags: z.array(z.string()).optional().default([]),
  linkList: z.array(linkListEntrySchema).optional().default([]),
});

export type StreamingTitleMeta = z.infer<typeof streamingMetaSchema>;

export const streamingEpisodeSchema = z.object({
  title: z.string().min(1),
  link: z.string().min(1),
});

export type StreamingEpisodeItem = z.infer<typeof streamingEpisodeSchema>;

export const upstreamSubtitleSchema = z.object({
  title: z.string().optional().default(""),
  language: z.string().optional().default(""),
  type: z.string().optional().default("application/x-subrip"),
  uri: z.string().min(1),
});

export const upstreamStreamEntrySchema = z.object({
  server: z.string().min(1),
  link: z.string().min(1),
  type: z.string().optional().default("m3u8"),
  quality: z.union([z.string(), z.number()]).optional(),
  subtitles: z.array(upstreamSubtitleSchema).optional().default([]),
  headers: z.record(z.string(), z.string()).optional(),
});

export type UpstreamStreamEntry = z.infer<typeof upstreamStreamEntrySchema>;

export interface NormalizedStreamingSubtitle {
  id: string;
  label: string;
  language: string;
  sourceMimeType: string;
  /** Same-origin WebVTT delivery URL signed by ChinnuVerse server (never exposes upstream keys) */
  vttBaseUrl: string;
}

export interface NormalizedStreamingServer {
  id: string;
  serverName: string;
  streamType: string;
  reportedQuality: string;
  reportedHeight: number | null;
  /** Server-signed ChinnuVerse HLS playlist URL */
  playbackUrl: string;
  subtitles: NormalizedStreamingSubtitle[];
}

export interface StreamingProviderRegistryEntry {
  providerId: StreamingProviderId;
  slug: string;
  displayName: string;
  tagline: string;
  brandAccentHex: string;
  brandTintClass: string;
  cardAspect: "poster" | "landscape";
  timeoutMs: number;
  maxRetries: number;
  iconFallback: string;
}

export interface ProviderDirectoryItem {
  providerId: StreamingProviderId;
  displayName: string;
  tagline: string;
  cardAspect: "poster" | "landscape";
  brandAccentHex: string;
  brandTintClass: string;
  apiInfo: ChinnuApisProviderInfo | null;
  status: ChinnuApisProviderStatus | null;
  error?: string;
}

export interface StreamingPlaybackProgressEntry {
  key: string;
  providerId: StreamingProviderId;
  titleLink: string;
  episodeLink: string;
  title: string;
  episodeLabel?: string;
  seasonIndex?: number;
  episodeIndex?: number;
  image?: string;
  mediaType: string;
  positionSeconds: number;
  durationSeconds: number;
  updatedAt: string;
}
