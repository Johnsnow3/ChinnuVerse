import type { MovieCard } from "@/types/media";
import type { GuestProgressEntry } from "@/components/home/PersonalHomeRails";
import {
  DEFAULT_USER_PREFERENCES,
  type PlayerUserPreferences,
} from "@/lib/playback/progress-store";
import type { DownloadHistoryEntry } from "@/lib/downloads/history-store";

export interface TimestampedMovieCard extends MovieCard {
  savedAt?: string;
}

function normalizeProvider(raw: unknown): "moviebox" | "jsmoviebox" {
  return raw === "jsmoviebox" ? "jsmoviebox" : "moviebox";
}

function makeMediaKey(item: Pick<MovieCard, "provider" | "subjectId">): string {
  return `${normalizeProvider(item.provider)}:${item.subjectId}`;
}

function toMs(iso?: string | null): number {
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Deduplicates cloud + guest watchlist items by (provider, subjectId).
 * Existing cloud records take precedence; preserves insertion/latest order.
 */
export function mergeWatchlistRecords(
  cloudItems: TimestampedMovieCard[],
  guestItems: TimestampedMovieCard[]
): {
  merged: TimestampedMovieCard[];
  toInsert: TimestampedMovieCard[];
} {
  const byKey = new Map<string, TimestampedMovieCard>();
  const toInsert: TimestampedMovieCard[] = [];

  for (const item of cloudItems) {
    if (!item?.subjectId) continue;
    const key = makeMediaKey(item);
    if (!byKey.has(key)) {
      byKey.set(key, { ...item, provider: normalizeProvider(item.provider) });
    }
  }

  for (const item of guestItems) {
    if (!item?.subjectId) continue;
    const key = makeMediaKey(item);
    if (!byKey.has(key)) {
      const normalized = {
        ...item,
        provider: normalizeProvider(item.provider),
        savedAt: item.savedAt || new Date().toISOString(),
      };
      byKey.set(key, normalized);
      toInsert.push(normalized);
    }
  }

  return {
    merged: Array.from(byKey.values()),
    toInsert,
  };
}

/**
 * Deduplicates cloud + guest watched items by (provider, subjectId),
 * preferring existing cloud record on conflict.
 */
export function mergeWatchedRecords(
  cloudItems: TimestampedMovieCard[],
  guestItems: TimestampedMovieCard[]
): {
  merged: TimestampedMovieCard[];
  toInsert: TimestampedMovieCard[];
} {
  return mergeWatchlistRecords(cloudItems, guestItems);
}

/**
 * Merges cloud + guest playback progress by composite key
 * (provider, subjectId, season, episode), keeping whichever has the newer updatedAt.
 */
export function mergeProgressRecords(
  cloudEntries: GuestProgressEntry[],
  guestEntries: GuestProgressEntry[]
): {
  merged: GuestProgressEntry[];
  toUpsert: GuestProgressEntry[];
} {
  const byKey = new Map<string, GuestProgressEntry>();
  const cloudMap = new Map<string, GuestProgressEntry>();

  const makeKey = (e: GuestProgressEntry) =>
    `${normalizeProvider(e.item.provider)}:${e.item.subjectId}:s${e.season ?? 0}:e${
      e.episode ?? 0
    }`;

  for (const entry of cloudEntries) {
    if (!entry?.item?.subjectId) continue;
    const k = makeKey(entry);
    const normalized: GuestProgressEntry = {
      ...entry,
      key: k,
      season: entry.season ?? 0,
      episode: entry.episode ?? 0,
      item: {
        ...entry.item,
        provider: normalizeProvider(entry.item.provider),
      },
    };
    byKey.set(k, normalized);
    cloudMap.set(k, normalized);
  }

  const toUpsert: GuestProgressEntry[] = [];

  for (const entry of guestEntries) {
    if (!entry?.item?.subjectId) continue;
    const k = makeKey(entry);
    const normalized: GuestProgressEntry = {
      ...entry,
      key: k,
      season: entry.season ?? 0,
      episode: entry.episode ?? 0,
      item: {
        ...entry.item,
        provider: normalizeProvider(entry.item.provider),
      },
    };

    const existing = cloudMap.get(k);
    if (!existing) {
      const prevGuest = byKey.get(k);
      if (!prevGuest || toMs(normalized.updatedAt) > toMs(prevGuest.updatedAt)) {
        byKey.set(k, normalized);
      }
      continue;
    }

    // Both exist: pick strictly newer timestamp (or higher position if identical ms)
    const guestMs = toMs(normalized.updatedAt);
    const cloudMs = toMs(existing.updatedAt);
    if (
      guestMs > cloudMs ||
      (guestMs === cloudMs && normalized.positionSeconds > existing.positionSeconds)
    ) {
      byKey.set(k, normalized);
      toUpsert.push(normalized);
    }
  }

  // Also include brand-new guest items (not in cloudMap) in toUpsert
  for (const [k, entry] of byKey.entries()) {
    if (!cloudMap.has(k)) {
      toUpsert.push(entry);
    }
  }

  const merged = Array.from(byKey.values()).sort(
    (a, b) => toMs(b.updatedAt) - toMs(a.updatedAt)
  );

  return { merged, toUpsert };
}

/**
 * Merges download history metadata without duplicating file transfers
 * and never storing URLs/tokens.
 */
export function mergeDownloadHistoryRecords(
  cloudRows: DownloadHistoryEntry[],
  guestRows: DownloadHistoryEntry[]
): {
  merged: DownloadHistoryEntry[];
  toInsert: DownloadHistoryEntry[];
} {
  const seenSig = new Set<string>();
  const makeSig = (d: DownloadHistoryEntry) =>
    `${d.provider}:${d.subjectId}:${d.season ?? 0}:${d.episode ?? 0}:${d.qualityLabel}:${d.fileName}`;

  const merged: DownloadHistoryEntry[] = [];
  const toInsert: DownloadHistoryEntry[] = [];

  for (const row of cloudRows) {
    seenSig.add(makeSig(row));
    merged.push(row);
  }

  for (const row of guestRows) {
    const sig = makeSig(row);
    if (!seenSig.has(sig)) {
      seenSig.add(sig);
      merged.push(row);
      toInsert.push(row);
    }
  }

  merged.sort((a, b) => toMs(b.startedAt) - toMs(a.startedAt));
  return { merged: merged.slice(0, 80), toInsert };
}

/**
 * Validates and merges cloud vs guest player preferences cleanly.
 * Preserves cloud values when cloud differs from factory defaults; adopts explicit guest settings otherwise.
 */
export function mergePreferences(
  cloudPrefs: PlayerUserPreferences | null,
  guestPrefs: Partial<PlayerUserPreferences> | null
): {
  merged: PlayerUserPreferences;
  shouldUpsert: boolean;
} {
  const safeQuality = (q: unknown): number | null =>
    q === 360 || q === 480 || q === 720 || q === 1080 ? q : null;

  const safeSpeed = (s: unknown): number =>
    typeof s === "number" && s >= 0.5 && s <= 2 ? Number(s.toFixed(2)) : 1;

  if (!cloudPrefs) {
    const adopted: PlayerUserPreferences = {
      preferredQuality:
        guestPrefs?.preferredQuality === undefined
          ? DEFAULT_USER_PREFERENCES.preferredQuality
          : safeQuality(guestPrefs.preferredQuality),
      subtitleLanguage:
        typeof guestPrefs?.subtitleLanguage === "string"
          ? guestPrefs.subtitleLanguage
          : null,
      subtitleFontSize:
        guestPrefs?.subtitleFontSize === "sm" ||
        guestPrefs?.subtitleFontSize === "md" ||
        guestPrefs?.subtitleFontSize === "lg"
          ? guestPrefs.subtitleFontSize
          : "md",
      subtitleBgOpacity:
        typeof guestPrefs?.subtitleBgOpacity === "number"
          ? Math.min(1, Math.max(0, guestPrefs.subtitleBgOpacity))
          : 0.75,
      autoplayNext: Boolean(guestPrefs?.autoplayNext),
      playbackSpeed: safeSpeed(guestPrefs?.playbackSpeed),
    };
    return { merged: adopted, shouldUpsert: true };
  }

  // Cloud exists: preserve existing cloud preferences, fill missing subtitleLanguage from guest if cloud is null
  const nextSubLang =
    cloudPrefs.subtitleLanguage ??
    (typeof guestPrefs?.subtitleLanguage === "string"
      ? guestPrefs.subtitleLanguage
      : null);

  const changed = nextSubLang !== cloudPrefs.subtitleLanguage;
  return {
    merged: {
      ...cloudPrefs,
      subtitleLanguage: nextSubLang,
    },
    shouldUpsert: changed,
  };
}

/**
 * Prevents open redirects inside auth callbacks / sign-in redirect targets.
 */
export function sanitizeSafeNextPath(raw?: string | null, fallback = "/profile"): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return fallback;
  }
  try {
    const parsed = new URL(trimmed, "http://localhost");
    if (parsed.origin !== "http://localhost") return fallback;
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return fallback;
  }
}
