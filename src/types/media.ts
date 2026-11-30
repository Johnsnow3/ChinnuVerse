export type ProviderKey = "moviebox" | "jsmoviebox";

export type MediaType = "movie" | "series" | "unknown";

export interface ImageAsset {
  url: string;
  width?: number;
  height?: number;
  blurHash?: string;
  avgHueDark?: string;
}

export interface CastMember {
  staffId: string;
  name: string;
  role: string;
  staffType: number;
  avatarUrl?: string;
}

export interface SeasonSummary {
  seasonNumber: number;
  maxEpisodes: number;
  availableEpisodes: number[];
  resolutions: number[];
}

export interface MovieCard {
  id: string; // `${provider}:${subjectId}`
  provider: ProviderKey;
  providerId: string;
  subjectId: string;
  detailPath?: string;
  title: string;
  posterUrl?: string;
  backdropUrl?: string;
  year?: number;
  releaseDate?: string;
  rating?: number;
  ratingCount?: number;
  durationSeconds?: number;
  genres: string[];
  country?: string;
  languageLabel?: string;
  mediaType: MediaType;
  overview?: string;
  hasResource: boolean;
  subtitleLanguages?: string[];
}

export interface TitleDetails extends MovieCard {
  cast: CastMember[];
  seasons: SeasonSummary[];
  trailerUrl?: string;
  trailerCoverUrl?: string;
  keywords: string[];
  isForbidden?: boolean;
}

export interface PlaybackVariant {
  id: string;
  label: string;
  quality?: number;
  format: string;
  codec?: string;
  sizeBytes?: number;
  durationSeconds?: number;
  url: string;
  isAvailable: boolean;
}

export interface DownloadVariant {
  id: string;
  label: string;
  quality?: number;
  format: string;
  codec?: string;
  sizeBytes?: number;
  url: string;
  vipLocked: boolean;
  isAvailable: boolean;
}

export interface SubtitleTrack {
  id: string;
  languageCode: string;
  languageLabel: string;
  format: "srt" | "vtt";
  url: string;
  sizeBytes?: number;
}

export interface Episode {
  seasonNumber: number;
  episodeNumber: number;
  title: string;
  overview?: string;
  thumbnailUrl?: string;
  runtimeSeconds?: number;
}

export interface MediaResolutionBundle {
  provider: ProviderKey;
  subjectId: string;
  detailPath: string;
  season: number;
  episode: number;
  hasResource: boolean;
  limited: boolean;
  streams: PlaybackVariant[];
  downloads: DownloadVariant[];
  captions: SubtitleTrack[];
}
