import type {
  DownloadVariant,
  MediaResolutionBundle,
  MediaType,
  MovieCard,
  PlaybackVariant,
  ProviderKey,
  SeasonSummary,
  SubtitleTrack,
  TitleDetails,
} from "@/types/media";
import type {
  HomepagePayload,
  HomepageSection,
  SearchResultPage,
  SearchSuggestionItem,
} from "@/types/provider";
import { validateAllowedMediaUrl } from "@/lib/security/url-guard";
import type {
  UpstreamSubject,
  upstreamHomepageSchema,
  upstreamItemDetailsSchema,
  upstreamMediaSchema,
  upstreamSearchSchema,
  upstreamSubtitlesResponseSchema,
  upstreamSuggestionsSchema,
} from "./schemas";
import type { z } from "zod";

const ADULT_SUGGESTION_RE =
  /\b(porn|xxx|hentai|sex\s+video|hardcore\s+sex|nude|onlyfans)\b/i;

const UNSAFE_TITLE_RE =
  /\b(porn|xxx|hentai|boobs|nude|naked|bhabhi|horny|perverted|wife\s*swap|pantasya|f\*ck|fuck|incest|erotic|pyasi|kamuk|uncut\s+web)\b/i;

const KNOWN_INDIAN_LANG_RE =
  /\[(hindi|telugu|tamil|malayalam|kannada|marathi|bengali|punjabi|gujarati)\b[^\]]*\]/i;

const UNSAFE_GENRE_TOKENS = new Set(["adult", "erotic"]);

export function hasUnsafeGenre(genres: string[]): boolean {
  return genres.some((g) => UNSAFE_GENRE_TOKENS.has(g.trim().toLowerCase()));
}

export function isUnsafeAdultTitle(title?: string | null): boolean {
  if (!title) return false;
  return UNSAFE_TITLE_RE.test(title);
}

export function extractVerifiedLanguageLabel(
  title?: string | null
): string | undefined {
  if (!title) return undefined;
  const match = title.match(KNOWN_INDIAN_LANG_RE);
  if (!match?.[1]) return undefined;
  const token = match[1].trim().toLowerCase();
  return token.charAt(0).toUpperCase() + token.slice(1);
}

export function mapMediaType(subjectType?: number): MediaType {
  if (subjectType === 1) return "movie";
  if (subjectType === 2) return "series";
  return "unknown";
}

export function isUnsafeAdultSubject(subject: UpstreamSubject): boolean {
  if (subject.isPornographic) return true;
  if (subject.webHighRisk) return true;
  if (isUnsafeAdultTitle(subject.title)) return true;
  const genres = (subject.genre || "")
    .split(",")
    .map((g) => g.trim())
    .filter(Boolean);
  return hasUnsafeGenre(genres);
}

export function isUnsafeSuggestionTerm(word: string): boolean {
  return ADULT_SUGGESTION_RE.test(word);
}

/**
 * Derive selectable episode numbers for a season.
 * Honors sparse comma-separated `allEp` lists observed in M0 (e.g. "1,2,4,5,6,7").
 */
export function parseAvailableEpisodes(
  maxEp: number,
  allEp?: string | null
): number[] {
  if (typeof allEp === "string" && allEp.trim().length > 0) {
    const parsed = Array.from(
      new Set(
        allEp
          .split(",")
          .map((token) => Number.parseInt(token.trim(), 10))
          .filter((n) => Number.isFinite(n) && n > 0)
      )
    ).sort((a, b) => a - b);
    if (parsed.length > 0) return parsed;
  }
  if (!Number.isFinite(maxEp) || maxEp <= 0) return [];
  return Array.from({ length: maxEp }, (_, idx) => idx + 1);
}

export function normalizeSubjectCard(
  provider: ProviderKey,
  subject: UpstreamSubject
): MovieCard {
  const yearMatch = subject.releaseDate?.match(/^(\d{4})/);
  const parsedYear = yearMatch?.[1]
    ? Number.parseInt(yearMatch[1], 10)
    : undefined;
  const parsedRating = subject.imdbRatingValue
    ? Number.parseFloat(subject.imdbRatingValue)
    : undefined;

  return {
    id: `${provider}:${subject.subjectId}`,
    provider,
    providerId: subject.subjectId,
    subjectId: subject.subjectId,
    detailPath: subject.detailPath || undefined,
    title: subject.title || "Untitled",
    posterUrl: subject.cover?.url || undefined,
    backdropUrl: subject.stills?.url || subject.trailer?.cover?.url || undefined,
    year: parsedYear && parsedYear > 1880 ? parsedYear : undefined,
    releaseDate: subject.releaseDate || undefined,
    rating:
      parsedRating !== undefined &&
      Number.isFinite(parsedRating) &&
      parsedRating > 0
        ? parsedRating
        : undefined,
    ratingCount: subject.imdbRatingCount || undefined,
    durationSeconds:
      subject.duration && subject.duration > 0 ? subject.duration : undefined,
    genres: (subject.genre || "")
      .split(",")
      .map((g) => g.trim())
      .filter(Boolean),
    country: subject.countryName || undefined,
    languageLabel: extractVerifiedLanguageLabel(subject.title),
    mediaType: mapMediaType(subject.subjectType),
    overview: subject.description || undefined,
    hasResource: Boolean(subject.hasResource),
    subtitleLanguages: (subject.subtitles || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  };
}

export function deduplicateCards(
  cards: MovieCard[],
  filterAdult = true
): MovieCard[] {
  const seen = new Set<string>();
  const out: MovieCard[] = [];
  for (const card of cards) {
    if (
      filterAdult &&
      (hasUnsafeGenre(card.genres) || isUnsafeAdultTitle(card.title))
    ) {
      continue;
    }
    if (seen.has(card.id)) continue;
    seen.add(card.id);
    out.push(card);
  }
  return out;
}

export function normalizeHomepage(
  provider: ProviderKey,
  raw: z.infer<typeof upstreamHomepageSchema>,
  filterAdult = true
): HomepagePayload {
  const heroBanners: MovieCard[] = [];
  const sections: HomepageSection[] = [];

  for (const op of raw.data.operatingList) {
    if (op.type === "BANNER" && op.banner?.items) {
      for (const b of op.banner.items) {
        if (!b.subject) continue;
        if (filterAdult && isUnsafeAdultSubject(b.subject)) continue;
        const card = normalizeSubjectCard(provider, b.subject);
        if (b.image?.url && !card.backdropUrl) {
          card.backdropUrl = b.image.url;
        }
        heroBanners.push(card);
      }
      continue;
    }

    let rawSubjects: UpstreamSubject[] = [];
    let kind: HomepageSection["kind"] = "rail";

    if (op.type === "SUBJECTS_MOVIE" && op.subjects) {
      rawSubjects = op.subjects;
      kind = "rail";
    } else if (op.type === "PLAY_LIST" && op.subjects) {
      rawSubjects = op.subjects;
      kind = "playlist";
    } else if (op.type === "APPOINTMENT_LIST" && op.subjects) {
      rawSubjects = op.subjects;
      kind = "upcoming";
    } else if (op.type === "CUSTOM" && op.customData?.items) {
      rawSubjects = op.customData.items
        .map((i) => i.subject)
        .filter((s): s is UpstreamSubject => Boolean(s));
      kind = "rail";
    }

    const filtered = rawSubjects
      .filter((s) => !(filterAdult && isUnsafeAdultSubject(s)))
      .map((s) => normalizeSubjectCard(provider, s));
    const unique = deduplicateCards(filtered, filterAdult);

    if (unique.length > 0 && op.title) {
      sections.push({
        id: `${op.type.toLowerCase()}-${sections.length + 1}`,
        title: op.title,
        kind,
        items: unique,
      });
    }
  }

  return {
    provider,
    fallbackUsed: false,
    heroBanners: deduplicateCards(heroBanners, filterAdult),
    sections,
    platforms: raw.data.platformList.map((p) => p.name).filter(Boolean),
  };
}

export function normalizeSearchResults(
  provider: ProviderKey,
  query: string,
  page: number,
  perPage: number,
  raw: z.infer<typeof upstreamSearchSchema>,
  filterAdult = true
): SearchResultPage {
  const validItems = raw.data.items
    .filter((s) => !(filterAdult && isUnsafeAdultSubject(s)))
    .map((s) => normalizeSubjectCard(provider, s));

  return {
    provider,
    fallbackUsed: false,
    query,
    page: Number(raw.data.pager?.page ?? page) || page,
    perPage: Number(raw.data.pager?.perPage ?? perPage) || perPage,
    hasMore: Boolean(raw.data.pager?.hasMore),
    totalCount: Number(raw.data.pager?.totalCount ?? validItems.length),
    items: deduplicateCards(validItems, filterAdult),
  };
}

export function normalizeSuggestions(
  provider: ProviderKey,
  raw: z.infer<typeof upstreamSuggestionsSchema>,
  filterAdult = true
): SearchSuggestionItem[] {
  const seen = new Set<string>();
  const out: SearchSuggestionItem[] = [];
  for (const item of raw.data.items) {
    const word = item.word.trim();
    if (!word) continue;
    if (filterAdult && isUnsafeSuggestionTerm(word)) continue;
    if (filterAdult && item.subject && isUnsafeAdultSubject(item.subject)) {
      continue;
    }
    const key = word.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      word,
      subject: item.subject
        ? normalizeSubjectCard(provider, item.subject)
        : undefined,
    });
  }
  return out;
}

export function normalizeTitleDetails(
  provider: ProviderKey,
  raw: z.infer<typeof upstreamItemDetailsSchema>
): TitleDetails {
  const base = normalizeSubjectCard(provider, raw.data.subject);
  const cast = (raw.data.stars ?? [])
    .filter((s) => Boolean(s.name))
    .map((s) => ({
      staffId: s.staffId,
      name: s.name,
      role: s.character || (s.staffType === 2 ? "Director" : "Cast"),
      staffType: s.staffType,
      avatarUrl: s.avatarUrl || undefined,
    }));

  const seasons: SeasonSummary[] = (raw.data.resource?.seasons ?? [])
    .filter((se) => se.se > 0)
    .map((se) => ({
      seasonNumber: se.se,
      maxEpisodes: se.maxEp,
      availableEpisodes: parseAvailableEpisodes(se.maxEp, se.allEp),
      resolutions: Array.from(
        new Set(se.resolutions.map((r) => r.resolution).filter((r) => r > 0))
      ).sort((a, b) => a - b),
    }))
    .sort((a, b) => a.seasonNumber - b.seasonNumber);

  const keywords = (raw.data.metadata?.keyWords || "")
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);

  return {
    ...base,
    cast,
    seasons,
    trailerUrl: raw.data.subject.trailer?.videoAddress?.url || undefined,
    trailerCoverUrl: raw.data.subject.trailer?.cover?.url || undefined,
    keywords,
    isForbidden: Boolean(raw.data.isForbid),
  };
}

export function normalizeQualityLabel(qualityNum?: number): string {
  if (!qualityNum || !Number.isFinite(qualityNum)) return "Standard";
  if (qualityNum >= 2160) return "2160p";
  return `${qualityNum}p`;
}

export function normalizeMediaBundle(
  provider: ProviderKey,
  params: {
    subjectId: string;
    detailPath: string;
    season: number;
    episode: number;
  },
  raw: z.infer<typeof upstreamMediaSchema>
): MediaResolutionBundle {
  const streamInner = raw.data.stream?.data;
  const downloadInner = raw.data.downloads?.data;
  const subtitleInner = raw.data.subtitles?.data;

  const streamMap = new Map<string, PlaybackVariant>();

  // 1. Primary stream variants (streams[] uses `resolutions` string)
  for (const s of streamInner?.streams ?? []) {
    if (!s.url) continue;
    if (!validateAllowedMediaUrl(s.url).valid) continue;
    const quality = Number.parseInt(String(s.resolutions ?? "0"), 10) || undefined;
    const label = normalizeQualityLabel(quality);
    streamMap.set(label, {
      id: s.id,
      label,
      quality,
      format: s.format || "MP4",
      codec: s.codecName || undefined,
      sizeBytes: s.size ? Number(s.size) : undefined,
      durationSeconds: s.duration,
      url: s.url,
      isAvailable: true,
    });
  }

  // 2. Also inspect unlocked downloads[].streamUrl for variants omitted from streams[] (e.g. 360p)
  for (const d of downloadInner?.downloads ?? []) {
    if (d.vipLocked || !d.streamUrl) continue;
    if (!validateAllowedMediaUrl(d.streamUrl).valid) continue;
    const quality =
      typeof d.resolution === "number"
        ? d.resolution
        : Number.parseInt(String(d.resolution ?? "0"), 10) || undefined;
    const label = normalizeQualityLabel(quality);
    if (!streamMap.has(label)) {
      streamMap.set(label, {
        id: d.id,
        label,
        quality,
        format: d.format || "MP4",
        codec: d.codecName || undefined,
        sizeBytes: d.size ? Number(d.size) : undefined,
        durationSeconds: d.duration,
        url: d.streamUrl,
        isAvailable: true,
      });
    }
  }

  const streams = Array.from(streamMap.values()).sort(
    (a, b) => (a.quality ?? 0) - (b.quality ?? 0)
  );

  // 3. Strictly filter downloads to unlocked + valid allowlisted URLs
  // Prefer proxy-backed attachment/stream URLs over raw hotlink-blocked CDN URLs (`d.url` returns HTTP 429).
  const downloads: DownloadVariant[] = [];
  for (const d of downloadInner?.downloads ?? []) {
    const candidates = [d.downloadUrl, d.download_url, d.streamUrl, d.url];
    const targetUrl = candidates.find(
      (candidate): candidate is string =>
        Boolean(candidate) && validateAllowedMediaUrl(candidate!).valid
    );
    if (d.vipLocked || !targetUrl) continue;
    const quality =
      typeof d.resolution === "number"
        ? d.resolution
        : Number.parseInt(String(d.resolution ?? "0"), 10) || undefined;
    downloads.push({
      id: d.id,
      label: normalizeQualityLabel(quality),
      quality,
      format: d.format || "MP4",
      codec: d.codecName || undefined,
      sizeBytes: d.size ? Number(d.size) : undefined,
      url: targetUrl,
      vipLocked: false,
      isAvailable: true,
    });
  }
  downloads.sort((a, b) => (a.quality ?? 0) - (b.quality ?? 0));

  // 4. Normalize captions: prefer subtitle block (proxied CORS URLs) over raw download captions
  const rawCaptions =
    (subtitleInner?.captions?.length ? subtitleInner.captions : undefined) ??
    downloadInner?.captions ??
    [];
  const captions = normalizeSubtitleList(rawCaptions);

  const hasResource = Boolean(
    streamInner?.hasResource ||
      downloadInner?.hasResource ||
      streams.length > 0 ||
      downloads.length > 0
  );

  return {
    provider,
    subjectId: params.subjectId,
    detailPath: params.detailPath,
    season: params.season,
    episode: params.episode,
    hasResource,
    limited: Boolean(streamInner?.limited || downloadInner?.limited),
    streams,
    downloads,
    captions,
  };
}

export function normalizeSubtitleList(
  rawCaptions: NonNullable<
    z.infer<typeof upstreamSubtitlesResponseSchema>["data"]["data"]
  >["captions"]
): SubtitleTrack[] {
  const seen = new Set<string>();
  const tracks: SubtitleTrack[] = [];

  for (const c of rawCaptions ?? []) {
    if (!c.url) continue;
    if (!validateAllowedMediaUrl(c.url).valid) continue;
    const dedupKey = `${c.lan}:${c.id}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    tracks.push({
      id: c.id,
      languageCode: c.lan || "und",
      languageLabel: c.lanName || c.lan || "Unknown",
      format: c.url.includes(".vtt") ? "vtt" : "srt",
      url: c.url,
      sizeBytes: c.size ? Number(c.size) : undefined,
    });
  }

  return tracks;
}
