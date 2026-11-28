import type {
  MediaResolutionBundle,
  MovieCard,
  ProviderKey,
  SubtitleTrack,
  TitleDetails,
} from "./media";

export interface ProviderHealthStatus {
  provider: ProviderKey;
  healthy: boolean;
  latencyMs?: number;
  statusCode?: number;
  checkedAt: string;
  error?: string;
}

export interface HomepageSection {
  id: string;
  title: string;
  kind: "banner" | "rail" | "playlist" | "upcoming";
  items: MovieCard[];
}

export interface HomepagePayload {
  provider: ProviderKey;
  fallbackUsed: boolean;
  heroBanners: MovieCard[];
  sections: HomepageSection[];
  platforms: string[];
}

export interface SearchResultPage {
  provider: ProviderKey;
  fallbackUsed: boolean;
  query: string;
  page: number;
  perPage: number;
  hasMore: boolean;
  totalCount: number;
  items: MovieCard[];
}

export interface SearchSuggestionItem {
  word: string;
  subject?: MovieCard;
}

export interface MovieProvider {
  readonly key: ProviderKey;
  readonly baseUrl: string;
  homepage(): Promise<HomepagePayload>;
  trending(page?: number, perPage?: number): Promise<MovieCard[]>;
  popularSearches(): Promise<string[]>;
  search(params: {
    query: string;
    subjectType?: "ALL" | "MOVIES" | "TV_SERIES";
    page?: number;
    perPage?: number;
  }): Promise<SearchResultPage>;
  suggestions(query: string, perPage?: number): Promise<SearchSuggestionItem[]>;
  details(subjectId: string): Promise<TitleDetails>;
  recommendations(subjectId: string, page?: number, perPage?: number): Promise<MovieCard[]>;
  media(params: {
    subjectId: string;
    detailPath: string;
    season?: number;
    episode?: number;
  }): Promise<MediaResolutionBundle>;
  subtitles(params: {
    subjectId: string;
    detailPath: string;
    season?: number;
    episode?: number;
  }): Promise<SubtitleTrack[]>;
  healthcheck(): Promise<ProviderHealthStatus>;
}
