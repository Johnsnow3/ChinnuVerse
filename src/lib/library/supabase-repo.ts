import type { SupabaseClient } from "@supabase/supabase-js";
import type { MovieCard, MediaType, ProviderKey } from "@/types/media";
import type { GuestProgressEntry } from "@/components/home/PersonalHomeRails";
import {
  DEFAULT_USER_PREFERENCES,
  type PlayerUserPreferences,
  type SubtitleFontSize,
} from "@/lib/playback/progress-store";
import type { DownloadHistoryEntry, DownloadStatus } from "@/lib/downloads/history-store";
import type { LibrarySnapshotPayload, UserProfileSummary, UserRole } from "@/types/library";

export class LibrarySchemaPendingError extends Error {
  constructor(message = "Supabase library tables have not been migrated yet.") {
    super(message);
    this.name = "LibrarySchemaPendingError";
  }
}

export function isSchemaMissingError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return (
    err.code === "PGRST205" ||
    err.code === "42P01" ||
    Boolean(err.message?.includes("Could not find the table"))
  );
}

function asProvider(val: string): ProviderKey {
  return val === "jsmoviebox" ? "jsmoviebox" : "moviebox";
}

function asMediaType(val: string): MediaType {
  if (val === "movie" || val === "series") return val;
  return "unknown";
}

function asSubFontSize(val: unknown): SubtitleFontSize {
  if (val === "sm" || val === "md" || val === "lg") return val;
  return "md";
}

function asDownloadStatus(val: string): DownloadStatus {
  if (
    val === "started" ||
    val === "downloading" ||
    val === "handed_off" ||
    val === "completed" ||
    val === "failed" ||
    val === "cancelled"
  ) {
    return val;
  }
  return "started";
}

export function mapWatchlistRow(row: Record<string, unknown>): MovieCard {
  const provider = asProvider(String(row.provider_key || "moviebox"));
  const subjectId = String(row.subject_id || "");
  return {
    id: `${provider}:${subjectId}`,
    provider,
    providerId: subjectId,
    subjectId,
    detailPath: typeof row.detail_path === "string" ? row.detail_path : undefined,
    title: String(row.title_snapshot || "Untitled"),
    posterUrl:
      typeof row.poster_snapshot === "string" ? row.poster_snapshot : undefined,
    year: typeof row.year_snapshot === "number" ? row.year_snapshot : undefined,
    rating:
      typeof row.rating_snapshot === "number" ? row.rating_snapshot : undefined,
    genres: [],
    mediaType: asMediaType(String(row.media_type || "unknown")),
    hasResource: true,
  };
}

export function mapWatchedRow(row: Record<string, unknown>): MovieCard {
  return mapWatchlistRow(row);
}

export function mapProgressRow(row: Record<string, unknown>): GuestProgressEntry {
  const provider = asProvider(String(row.provider_key || "moviebox"));
  const subjectId = String(row.subject_id || "");
  const season = Number(row.season_number ?? 0);
  const episode = Number(row.episode_number ?? 0);
  return {
    key: `${provider}:${subjectId}:s${season}:e${episode}`,
    item: {
      id: `${provider}:${subjectId}`,
      provider,
      providerId: subjectId,
      subjectId,
      detailPath:
        typeof row.detail_path === "string" ? row.detail_path : undefined,
      title: String(row.title_snapshot || "Untitled"),
      posterUrl:
        typeof row.poster_snapshot === "string" ? row.poster_snapshot : undefined,
      genres: [],
      mediaType: asMediaType(String(row.media_type || "unknown")),
      hasResource: true,
    },
    positionSeconds: Number(row.position_seconds ?? 0),
    durationSeconds: Number(row.duration_seconds ?? 0),
    season,
    episode,
    completed: Boolean(row.completed),
    updatedAt:
      typeof row.updated_at === "string"
        ? row.updated_at
        : new Date().toISOString(),
  };
}

export function mapPreferencesRow(
  row: Record<string, unknown> | null
): PlayerUserPreferences {
  if (!row) return DEFAULT_USER_PREFERENCES;
  const q = row.preferred_quality;
  const speed = Number(row.playback_speed ?? 1);
  const opacity = Number(row.subtitle_bg_opacity ?? 0.75);
  return {
    preferredQuality: q === 360 || q === 480 || q === 720 || q === 1080 ? q : null,
    subtitleLanguage:
      typeof row.subtitle_language === "string" ? row.subtitle_language : null,
    subtitleFontSize: asSubFontSize(row.subtitle_font_size),
    subtitleBgOpacity:
      Number.isFinite(opacity) && opacity >= 0 && opacity <= 1 ? opacity : 0.75,
    autoplayNext: Boolean(row.autoplay_next),
    playbackSpeed:
      Number.isFinite(speed) && speed >= 0.5 && speed <= 2 ? speed : 1,
  };
}

export function mapDownloadRow(row: Record<string, unknown>): DownloadHistoryEntry {
  return {
    id: String(row.id || ""),
    provider: asProvider(String(row.provider_key || "moviebox")),
    subjectId: String(row.subject_id || ""),
    detailPath: typeof row.detail_path === "string" ? row.detail_path : undefined,
    mediaType: asMediaType(String(row.media_type || "unknown")),
    titleSnapshot: String(row.title_snapshot || "Untitled"),
    season:
      typeof row.season_number === "number" && row.season_number > 0
        ? row.season_number
        : undefined,
    episode:
      typeof row.episode_number === "number" && row.episode_number > 0
        ? row.episode_number
        : undefined,
    qualityLabel: String(row.quality_label || ""),
    format: String(row.format || "MP4"),
    sizeBytes:
      typeof row.size_bytes === "number" ? row.size_bytes : undefined,
    fileName: String(row.file_name || "download.mp4"),
    status: asDownloadStatus(String(row.status || "started")),
    startedAt:
      typeof row.started_at === "string"
        ? row.started_at
        : new Date().toISOString(),
    completedAt:
      typeof row.completed_at === "string" ? row.completed_at : undefined,
    errorCode: typeof row.error_code === "string" ? row.error_code : undefined,
  };
}

export async function fetchCloudLibrarySnapshot(
  supabase: SupabaseClient,
  userId: string
): Promise<LibrarySnapshotPayload> {
  const [wlRes, wdRes, prRes, pfRes, dlRes] = await Promise.all([
    supabase
      .from("watchlist_items")
      .select("*")
      .eq("user_id", userId)
      .order("added_at", { ascending: false })
      .limit(200),
    supabase
      .from("watched_items")
      .select("*")
      .eq("user_id", userId)
      .order("watched_at", { ascending: false })
      .limit(200),
    supabase
      .from("playback_progress")
      .select("*")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(100),
    supabase
      .from("user_preferences")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("download_history")
      .select("*")
      .eq("user_id", userId)
      .order("started_at", { ascending: false })
      .limit(80),
  ]);

  for (const res of [wlRes, wdRes, prRes, pfRes, dlRes]) {
    if (isSchemaMissingError(res.error)) {
      throw new LibrarySchemaPendingError();
    }
    if (res.error) {
      throw new Error(res.error.message);
    }
  }

  return {
    watchlist: (wlRes.data || []).map((r) =>
      mapWatchlistRow(r as Record<string, unknown>)
    ),
    watched: (wdRes.data || []).map((r) =>
      mapWatchedRow(r as Record<string, unknown>)
    ),
    progress: (prRes.data || []).map((r) =>
      mapProgressRow(r as Record<string, unknown>)
    ),
    preferences: mapPreferencesRow(
      (pfRes.data as Record<string, unknown> | null) ?? null
    ),
    downloads: (dlRes.data || []).map((r) =>
      mapDownloadRow(r as Record<string, unknown>)
    ),
  };
}

export async function ensureUserProfileRows(
  supabase: SupabaseClient,
  user: { id: string; email?: string | null; user_metadata?: Record<string, unknown> }
): Promise<{ displayName: string; avatarUrl: string | null; role: UserRole }> {
  const fallbackName =
    (typeof user.user_metadata?.display_name === "string"
      ? user.user_metadata.display_name.trim()
      : "") ||
    user.email?.split("@")[0] ||
    "Member";

  const { data: prof } = await supabase
    .from("profiles")
    .select("display_name, avatar_url")
    .eq("id", user.id)
    .maybeSingle();

  if (!prof) {
    await supabase.from("profiles").upsert(
      {
        id: user.id,
        display_name: fallbackName,
        avatar_url:
          typeof user.user_metadata?.avatar_url === "string"
            ? user.user_metadata.avatar_url
            : null,
      },
      { onConflict: "id" }
    );
  }

  const { data: roleRow } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  return {
    displayName: prof?.display_name || fallbackName,
    avatarUrl: prof?.avatar_url || null,
    role: roleRow?.role === "admin" ? "admin" : "user",
  };
}

export function buildProfileSummary(params: {
  id: string;
  email: string | null;
  emailConfirmed: boolean;
  displayName: string;
  avatarUrl: string | null;
  role: UserRole;
}): UserProfileSummary {
  return {
    id: params.id,
    email: params.email,
    emailConfirmed: params.emailConfirmed,
    displayName: params.displayName,
    avatarUrl: params.avatarUrl,
    role: params.role,
  };
}
