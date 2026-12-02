export type LiveTvApiVersion = "v1" | "v2";

export interface LiveTvChannel {
  id: string;
  name: string;
  category: string;
  language: string;
  tags: string[];
  logoUrl?: string;
  version: LiveTvApiVersion;
  /** True only when the upstream API explicitly marks or supports a JSON stream endpoint. */
  hasLiveIndicator: boolean;
}

export interface LiveTvCataloguePayload {
  version: LiveTvApiVersion;
  count: number;
  categories: string[];
  languages: string[];
  channels: LiveTvChannel[];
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
  | "resolving"
  | "connecting"
  | "loading"
  | "playing"
  | "buffering"
  | "paused"
  | "reconnecting"
  | "unavailable"
  | "unsupported"
  | "error";
