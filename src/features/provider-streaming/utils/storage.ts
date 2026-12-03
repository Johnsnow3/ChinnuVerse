"use client";

import type {
  StreamingPlaybackProgressEntry,
  StreamingPostItem,
  StreamingProviderId,
} from "../types";

export const STREAMING_SAVED_KEY = "chinnuverse_streaming_saved_v1";
export const STREAMING_PROGRESS_KEY = "chinnuverse_streaming_progress_v1";
export const STREAMING_PREFS_KEY = "chinnuverse_streaming_prefs_v1";

export interface SavedStreamingTitle {
  id: string; // `${providerId}:${link}`
  providerId: StreamingProviderId;
  link: string;
  title: string;
  image?: string;
  savedAt: string;
}

export interface StreamingPlayerPreferences {
  preferredQualityByProvider: Partial<Record<StreamingProviderId, string>>;
  preferredServerByProvider: Partial<Record<StreamingProviderId, string>>;
  playbackRate: number;
  preferredSubtitleLang: string | null;
  preferredAudioLang: string | null;
  fitMode: "contain" | "cover";
}

export const DEFAULT_STREAMING_PREFS: StreamingPlayerPreferences = {
  preferredQualityByProvider: {},
  preferredServerByProvider: {},
  playbackRate: 1,
  preferredSubtitleLang: null,
  preferredAudioLang: null,
  fitMode: "contain",
};

function safeReadJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors cleanly
  }
}

export function makeStreamingTitleId(
  providerId: StreamingProviderId,
  link: string
): string {
  return `${providerId}:${link}`;
}

export function readSavedStreamingTitles(): SavedStreamingTitle[] {
  const list = safeReadJson<SavedStreamingTitle[]>(STREAMING_SAVED_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function isStreamingTitleSaved(
  providerId: StreamingProviderId,
  link: string
): boolean {
  const id = makeStreamingTitleId(providerId, link);
  return readSavedStreamingTitles().some((x) => x.id === id);
}

export function toggleSavedStreamingTitle(
  providerId: StreamingProviderId,
  item: Pick<StreamingPostItem, "link" | "title" | "image">
): { saved: boolean; items: SavedStreamingTitle[] } {
  const current = readSavedStreamingTitles();
  const id = makeStreamingTitleId(providerId, item.link);
  const exists = current.some((x) => x.id === id);
  const next = exists
    ? current.filter((x) => x.id !== id)
    : [
        {
          id,
          providerId,
          link: item.link,
          title: item.title,
          image: item.image,
          savedAt: new Date().toISOString(),
        },
        ...current,
      ].slice(0, 120);
  safeWriteJson(STREAMING_SAVED_KEY, next);
  return { saved: !exists, items: next };
}

export function readAllStreamingProgress(): StreamingPlaybackProgressEntry[] {
  const list = safeReadJson<StreamingPlaybackProgressEntry[]>(
    STREAMING_PROGRESS_KEY,
    []
  );
  return Array.isArray(list) ? list : [];
}

export function getStreamingTitleProgress(
  providerId: StreamingProviderId,
  titleOrEpisodeLink: string
): StreamingPlaybackProgressEntry | null {
  const all = readAllStreamingProgress();
  return (
    all.find(
      (entry) =>
        entry.providerId === providerId &&
        (entry.episodeLink === titleOrEpisodeLink ||
          entry.titleLink === titleOrEpisodeLink)
    ) ?? null
  );
}

export function saveStreamingProgress(params: {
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
}): StreamingPlaybackProgressEntry | null {
  if (
    !Number.isFinite(params.positionSeconds) ||
    !Number.isFinite(params.durationSeconds) ||
    params.positionSeconds <= 0 ||
    params.durationSeconds <= 1
  ) {
    return null;
  }

  const key = `${params.providerId}:${params.titleLink}`;
  const current = readAllStreamingProgress().filter((e) => e.key !== key);

  // Clear finished title when >=94% completed cleanly
  if (params.positionSeconds / params.durationSeconds >= 0.94) {
    safeWriteJson(STREAMING_PROGRESS_KEY, current);
    return null;
  }

  const nextEntry: StreamingPlaybackProgressEntry = {
    key,
    providerId: params.providerId,
    titleLink: params.titleLink,
    episodeLink: params.episodeLink,
    title: params.title,
    episodeLabel: params.episodeLabel,
    seasonIndex: params.seasonIndex,
    episodeIndex: params.episodeIndex,
    image: params.image,
    mediaType: params.mediaType,
    positionSeconds: Math.floor(params.positionSeconds),
    durationSeconds: Math.floor(params.durationSeconds),
    updatedAt: new Date().toISOString(),
  };

  const next = [nextEntry, ...current].slice(0, 60);
  safeWriteJson(STREAMING_PROGRESS_KEY, next);
  return nextEntry;
}

export function removeStreamingProgress(key: string): void {
  const next = readAllStreamingProgress().filter((entry) => entry.key !== key);
  safeWriteJson(STREAMING_PROGRESS_KEY, next);
}

export function readStreamingPreferences(): StreamingPlayerPreferences {
  const parsed = safeReadJson<Partial<StreamingPlayerPreferences>>(
    STREAMING_PREFS_KEY,
    {}
  );
  return {
    ...DEFAULT_STREAMING_PREFS,
    ...parsed,
    preferredQualityByProvider: {
      ...DEFAULT_STREAMING_PREFS.preferredQualityByProvider,
      ...(parsed.preferredQualityByProvider ?? {}),
    },
    preferredServerByProvider: {
      ...DEFAULT_STREAMING_PREFS.preferredServerByProvider,
      ...(parsed.preferredServerByProvider ?? {}),
    },
  };
}

export function updateStreamingPreferences(
  patch: Partial<StreamingPlayerPreferences>
): StreamingPlayerPreferences {
  const prev = readStreamingPreferences();
  const next: StreamingPlayerPreferences = {
    ...prev,
    ...patch,
    preferredQualityByProvider: {
      ...prev.preferredQualityByProvider,
      ...(patch.preferredQualityByProvider ?? {}),
    },
    preferredServerByProvider: {
      ...prev.preferredServerByProvider,
      ...(patch.preferredServerByProvider ?? {}),
    },
  };
  safeWriteJson(STREAMING_PREFS_KEY, next);
  return next;
}
