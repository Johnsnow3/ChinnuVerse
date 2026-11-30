import type {
  MovieCard,
  PlaybackVariant,
  ProviderKey,
  SeasonSummary,
} from "@/types/media";
import {
  GUEST_PROGRESS_KEY,
  type GuestProgressEntry,
} from "@/components/home/PersonalHomeRails";

export const USER_PREFS_KEY = "chinnuverse_preferences_v1";
export const COMPLETION_THRESHOLD = 0.9;

export type SubtitleFontSize = "sm" | "md" | "lg";

export interface PlayerUserPreferences {
  preferredQuality: number | null;
  subtitleLanguage: string | null;
  subtitleFontSize: SubtitleFontSize;
  subtitleBgOpacity: number;
  autoplayNext: boolean;
  playbackSpeed: number;
}

export const DEFAULT_USER_PREFERENCES: PlayerUserPreferences = {
  preferredQuality: null,
  subtitleLanguage: null,
  subtitleFontSize: "md",
  subtitleBgOpacity: 0.75,
  autoplayNext: false,
  playbackSpeed: 1,
};

export function makeProgressKey(
  provider: ProviderKey,
  subjectId: string,
  season = 0,
  episode = 0
): string {
  return `${provider}:${subjectId}:s${season}:e${episode}`;
}

export function readAllPlaybackProgress(): GuestProgressEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(GUEST_PROGRESS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getPlaybackProgress(
  provider: ProviderKey,
  subjectId: string,
  season = 0,
  episode = 0
): GuestProgressEntry | null {
  const key = makeProgressKey(provider, subjectId, season, episode);
  const all = readAllPlaybackProgress();
  return (
    all.find((entry) => entry.key === key) ??
    all.find(
      (entry) =>
        entry.item?.subjectId === subjectId &&
        (entry.season ?? 0) === season &&
        (entry.episode ?? 0) === episode
    ) ??
    null
  );
}

export function savePlaybackProgress(params: {
  item: MovieCard;
  positionSeconds: number;
  durationSeconds: number;
  season?: number;
  episode?: number;
  completionThreshold?: number;
}): GuestProgressEntry | null {
  if (typeof window === "undefined") return null;
  const {
    item,
    positionSeconds,
    durationSeconds,
    season = 0,
    episode = 0,
    completionThreshold = COMPLETION_THRESHOLD,
  } = params;

  if (
    !Number.isFinite(positionSeconds) ||
    !Number.isFinite(durationSeconds) ||
    durationSeconds <= 0 ||
    positionSeconds < 0
  ) {
    return null;
  }

  const ratio = positionSeconds / durationSeconds;
  const completed = ratio >= completionThreshold;
  const key = makeProgressKey(item.provider, item.subjectId, season, episode);

  const entry: GuestProgressEntry = {
    key,
    item,
    positionSeconds: Math.round(positionSeconds),
    durationSeconds: Math.round(durationSeconds),
    season,
    episode,
    completed,
    updatedAt: new Date().toISOString(),
  };

  try {
    const prev = readAllPlaybackProgress();
    const filtered = prev.filter((e) => e.key !== key);
    const next = [entry, ...filtered].slice(0, 60);
    localStorage.setItem(GUEST_PROGRESS_KEY, JSON.stringify(next));
    window.dispatchEvent(
      new CustomEvent("chinnuverse:progress-updated", {
        detail: { action: "upsert", entry },
      })
    );
  } catch {
    // Ignore storage quota issues
  }

  return entry;
}

export function resetPlaybackProgress(
  provider: ProviderKey,
  subjectId: string,
  season = 0,
  episode = 0
): void {
  if (typeof window === "undefined") return;
  const key = makeProgressKey(provider, subjectId, season, episode);
  try {
    const prev = readAllPlaybackProgress();
    const next = prev.filter((e) => e.key !== key);
    localStorage.setItem(GUEST_PROGRESS_KEY, JSON.stringify(next));
    window.dispatchEvent(
      new CustomEvent("chinnuverse:progress-updated", {
        detail: { action: "delete", provider, subjectId, season, episode },
      })
    );
  } catch {
    // Ignore
  }
}

export function getUserPreferences(): PlayerUserPreferences {
  if (typeof window === "undefined") return DEFAULT_USER_PREFERENCES;
  try {
    const raw = localStorage.getItem(USER_PREFS_KEY);
    if (!raw) return DEFAULT_USER_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<PlayerUserPreferences>;
    return {
      preferredQuality:
        typeof parsed.preferredQuality === "number"
          ? parsed.preferredQuality
          : DEFAULT_USER_PREFERENCES.preferredQuality,
      subtitleLanguage:
        typeof parsed.subtitleLanguage === "string" || parsed.subtitleLanguage === null
          ? parsed.subtitleLanguage
          : null,
      subtitleFontSize:
        parsed.subtitleFontSize === "sm" ||
        parsed.subtitleFontSize === "md" ||
        parsed.subtitleFontSize === "lg"
          ? parsed.subtitleFontSize
          : "md",
      subtitleBgOpacity:
        typeof parsed.subtitleBgOpacity === "number"
          ? Math.min(1, Math.max(0, parsed.subtitleBgOpacity))
          : 0.75,
      autoplayNext: Boolean(parsed.autoplayNext),
      playbackSpeed:
        typeof parsed.playbackSpeed === "number" &&
        parsed.playbackSpeed >= 0.5 &&
        parsed.playbackSpeed <= 2
          ? parsed.playbackSpeed
          : 1,
    };
  } catch {
    return DEFAULT_USER_PREFERENCES;
  }
}

export function saveUserPreferences(
  patch: Partial<PlayerUserPreferences>
): PlayerUserPreferences {
  const merged = { ...getUserPreferences(), ...patch };
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(USER_PREFS_KEY, JSON.stringify(merged));
      window.dispatchEvent(
        new CustomEvent("chinnuverse:preferences-updated", {
          detail: { preferences: merged },
        })
      );
    } catch {
      // Ignore
    }
  }
  return merged;
}

export function pickLowestAvailableVariant(
  variants: PlaybackVariant[]
): PlaybackVariant | null {
  const available = variants.filter((v) => v.isAvailable && v.url);
  if (available.length === 0) return null;

  const h264Pool = available.filter(
    (v) => !v.codec || v.codec.toLowerCase() !== "hevc"
  );
  const pool = h264Pool.length > 0 ? h264Pool : available;

  return (
    pool.find((v) => v.quality === 360) ??
    pool.find((v) => v.quality === 480) ??
    [...pool].sort(
      (a, b) =>
        (a.quality ?? Number.MAX_SAFE_INTEGER) -
        (b.quality ?? Number.MAX_SAFE_INTEGER)
    )[0] ??
    available[0]!
  );
}

export function resolveInitialVariantWithNotice(
  variants: PlaybackVariant[],
  preferredQuality: number | null
): { variant: PlaybackVariant | null; savedUnavailable: boolean } {
  const available = variants.filter((v) => v.isAvailable && v.url);
  if (available.length === 0) {
    return { variant: null, savedUnavailable: false };
  }

  const h264Pool = available.filter(
    (v) => !v.codec || v.codec.toLowerCase() !== "hevc"
  );
  const pool = h264Pool.length > 0 ? h264Pool : available;

  if (preferredQuality !== null && Number.isFinite(preferredQuality)) {
    const exactInPool = pool.find((v) => v.quality === preferredQuality);
    if (exactInPool) {
      return { variant: exactInPool, savedUnavailable: false };
    }
    const exactAny = available.find((v) => v.quality === preferredQuality);
    if (exactAny) {
      return { variant: exactAny, savedUnavailable: false };
    }
    // Saved quality unavailable on this title: choose lowest available (never silently upgrade)
    return {
      variant: pickLowestAvailableVariant(available),
      savedUnavailable: true,
    };
  }

  return {
    variant: pickLowestAvailableVariant(available),
    savedUnavailable: false,
  };
}

/**
 * Selects initial stream variant: honors explicit saved quality when present,
 * otherwise starts at lowest available quality (preferring 360p, then 480p).
 * Never silently upgrades to a higher quality.
 */
export function pickBestInitialVariant(
  variants: PlaybackVariant[],
  preferredQuality: number | null
): PlaybackVariant | null {
  return resolveInitialVariantWithNotice(variants, preferredQuality).variant;
}

export interface EpisodePointer {
  season: number;
  episode: number;
}

export function getAdjacentEpisodes(
  seasons: SeasonSummary[],
  currentSeason: number,
  currentEpisode: number
): { prev: EpisodePointer | null; next: EpisodePointer | null } {
  const ordered: EpisodePointer[] = [];
  const sortedSeasons = [...seasons].sort(
    (a, b) => a.seasonNumber - b.seasonNumber
  );

  for (const s of sortedSeasons) {
    for (const ep of s.availableEpisodes) {
      ordered.push({ season: s.seasonNumber, episode: ep });
    }
  }

  const idx = ordered.findIndex(
    (p) => p.season === currentSeason && p.episode === currentEpisode
  );
  if (idx === -1) return { prev: null, next: null };

  return {
    prev: idx > 0 ? ordered[idx - 1]! : null,
    next: idx < ordered.length - 1 ? ordered[idx + 1]! : null,
  };
}
