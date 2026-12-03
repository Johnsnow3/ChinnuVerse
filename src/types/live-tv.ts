export type LiveTvApiVersion = "v1" | "v2";

export interface LiveTvChannel {
  id: string;
  name: string;
  category: string;
  language: string;
  tags: string[];
  logoUrl?: string;
  version: LiveTvApiVersion;
  /** True only when listed by a provider endpoint supporting resolution attempts; playback readiness is checked just-in-time. */
  hasLiveIndicator: boolean;
  /** Validated read-only upstream route presence flags (never loaded or linked in player UI). */
  hasProviderEmbedRef?: boolean;
  hasProviderWatchRef?: boolean;
}

export interface LiveTvSyncDiagnostics {
  source: "server" | "browser" | "cache_fallback";
  providerCount: number | null;
  fetchedCount: number;
  uniqueIdCount: number;
  duplicateIdCount: number;
  rejectedCount: number;
  countMismatch: boolean;
  prefixCounts: Record<string, number>;
  lastSyncedAt: string;
  lastSyncError: string | null;
}

export interface LiveTvCataloguePayload {
  version: LiveTvApiVersion;
  /** True total unfiltered channel count from the synced catalogue snapshot. */
  totalCount: number;
  /** Backwards-compatible count alias representing filtered channel count when filters apply or totalCount unfiltered. */
  count: number;
  filteredCount: number;
  categories: string[];
  languages: string[];
  tags: string[];
  channels: LiveTvChannel[];
  diagnostics?: LiveTvSyncDiagnostics;
  /** True when SSR sent only the first visible page slice and full index hydrates on client. */
  isPartial?: boolean;
}

export interface LiveTvDrmConfig {
  type: "clearkey";
  keyId: string;
  key: string;
}

export interface LiveTvServer {
  key: string;
  label: string;
  type: "hls";
  playableUrl: string;
}

export type LiveTvStreamKind = "dash" | "hls" | "unavailable";

export interface LiveTvStreamResolution {
  id: string;
  name: string;
  category?: string;
  language?: string;
  logoUrl?: string;
  version: LiveTvApiVersion;
  streamKind: LiveTvStreamKind;
  sources: string[];
  drm: LiveTvDrmConfig | null;
  servers: LiveTvServer[];
  resolvedVia?: "server" | "browser_direct";
  unavailableReason?:
    | "no_public_stream"
    | "no_active_server"
    | "unallowlisted_source"
    | "upstream_unavailable";
}

export interface LiveTvGuideProgramme {
  title: string;
  start: number;
  stop: number;
  startTime?: string;
  stopTime?: string;
  description?: string;
  category?: string;
  imageUrl?: string;
}

export type LiveTvGuideStatus =
  | "available"
  | "empty"
  | "unsupported"
  | "unavailable";

export interface LiveTvGuidePayload {
  channelId: string;
  status: LiveTvGuideStatus;
  nowPlaying: LiveTvGuideProgramme | null;
  upNext: LiveTvGuideProgramme | null;
  upcoming: LiveTvGuideProgramme[];
  guide: LiveTvGuideProgramme[];
  message?: string;
}

export interface LiveTvQualityOption {
  id: string;
  label: string;
  height?: number;
  bitrate?: number;
}

export type LiveTvStage =
  | "listed"
  | "resolving"
  | "resolved"
  | "connecting"
  | "loading"
  | "manifest_loaded"
  | "playing"
  | "buffering"
  | "paused"
  | "reconnecting"
  | "unavailable"
  | "unsupported"
  | "error";
