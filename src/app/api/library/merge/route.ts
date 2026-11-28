import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerAuthContext } from "@/lib/supabase/server";
import {
  ensureUserProfileRows,
  fetchCloudLibrarySnapshot,
  isSchemaMissingError,
  LibrarySchemaPendingError,
} from "@/lib/library/supabase-repo";
import {
  mergeDownloadHistoryRecords,
  mergePreferences,
  mergeProgressRecords,
  mergeWatchedRecords,
  mergeWatchlistRecords,
} from "@/lib/library/merge";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import type { MergeSummaryResult } from "@/types/library";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store, max-age=0" };

const movieCardSchema = z
  .object({
    id: z.string().max(100),
    provider: z.enum(["moviebox", "jsmoviebox"]),
    providerId: z.string().max(80).optional(),
    subjectId: z.string().min(1).max(80),
    detailPath: z.string().max(180).optional(),
    title: z.string().min(1).max(240),
    posterUrl: z.string().max(500).optional(),
    year: z.number().int().min(1850).max(2100).optional(),
    rating: z.number().min(0).max(10).optional(),
    genres: z.array(z.string()).default([]),
    mediaType: z.enum(["movie", "series", "unknown"]),
    hasResource: z.boolean().default(true),
  })
  .transform((c) => ({
    ...c,
    providerId: c.providerId || c.subjectId,
  }));

const progressEntrySchema = z.object({
  key: z.string().max(160),
  item: movieCardSchema,
  positionSeconds: z.number().min(0).max(100_000),
  durationSeconds: z.number().min(0).max(100_000),
  season: z.number().int().min(0).max(200).optional(),
  episode: z.number().int().min(0).max(2000).optional(),
  updatedAt: z.string().max(64),
  completed: z.boolean().optional(),
});

const downloadEntrySchema = z.object({
  id: z.string().max(80),
  provider: z.enum(["moviebox", "jsmoviebox"]),
  subjectId: z.string().min(1).max(80),
  detailPath: z.string().max(180).optional(),
  mediaType: z.enum(["movie", "series", "unknown"]),
  titleSnapshot: z.string().min(1).max(240),
  season: z.number().int().min(0).max(200).optional(),
  episode: z.number().int().min(0).max(2000).optional(),
  qualityLabel: z.string().max(32),
  format: z.string().max(24),
  sizeBytes: z.number().min(0).optional(),
  fileName: z.string().min(1).max(240),
  status: z.enum([
    "started",
    "downloading",
    "handed_off",
    "completed",
    "failed",
    "cancelled",
  ]),
  startedAt: z.string().max(64),
  completedAt: z.string().max(64).optional(),
  errorCode: z.string().max(64).optional(),
});

const mergeBodySchema = z.object({
  watchlist: z.array(movieCardSchema).max(200).default([]),
  watched: z.array(movieCardSchema).max(200).default([]),
  progress: z.array(progressEntrySchema).max(100).default([]),
  downloads: z.array(downloadEntrySchema).max(80).default([]),
  preferences: z
    .object({
      preferredQuality: z
        .union([
          z.literal(360),
          z.literal(480),
          z.literal(720),
          z.literal(1080),
          z.null(),
        ])
        .optional(),
      subtitleLanguage: z.string().max(48).nullable().optional(),
      subtitleFontSize: z.enum(["sm", "md", "lg"]).optional(),
      subtitleBgOpacity: z.number().min(0).max(1).optional(),
      autoplayNext: z.boolean().optional(),
      playbackSpeed: z.number().min(0.5).max(2).optional(),
    })
    .optional(),
});

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`library-merge:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many sync requests. Please wait a moment." },
      { status: 429, headers: NO_STORE }
    );
  }

  const ctx = await getServerAuthContext();
  if (!ctx.configured || !ctx.supabase) {
    return NextResponse.json(
      { error: "Supabase authentication is not configured." },
      { status: 503, headers: NO_STORE }
    );
  }
  if (!ctx.user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401, headers: NO_STORE }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400, headers: NO_STORE }
    );
  }

  const parsed = mergeBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid guest library payload." },
      { status: 400, headers: NO_STORE }
    );
  }

  try {
    await ensureUserProfileRows(ctx.supabase, ctx.user);
    const cloud = await fetchCloudLibrarySnapshot(ctx.supabase, ctx.user.id);

    const wlMerge = mergeWatchlistRecords(cloud.watchlist, parsed.data.watchlist);
    const wdMerge = mergeWatchedRecords(cloud.watched, parsed.data.watched);
    const prMerge = mergeProgressRecords(cloud.progress, parsed.data.progress);
    const dlMerge = mergeDownloadHistoryRecords(
      cloud.downloads,
      parsed.data.downloads
    );
    const prefMerge = mergePreferences(
      cloud.preferences,
      parsed.data.preferences ?? null
    );

    if (wlMerge.toInsert.length > 0) {
      const { error } = await ctx.supabase.from("watchlist_items").upsert(
        wlMerge.toInsert.map((item) => ({
          user_id: ctx.user!.id,
          provider_key: item.provider,
          subject_id: item.subjectId,
          detail_path: item.detailPath ?? null,
          media_type: item.mediaType,
          title_snapshot: item.title,
          poster_snapshot: item.posterUrl ?? null,
          year_snapshot: item.year ?? null,
          rating_snapshot: item.rating ?? null,
        })),
        { onConflict: "user_id,provider_key,subject_id", ignoreDuplicates: true }
      );
      if (isSchemaMissingError(error)) throw new LibrarySchemaPendingError();
      if (error) throw new Error(error.message);
    }

    if (wdMerge.toInsert.length > 0) {
      const { error } = await ctx.supabase.from("watched_items").upsert(
        wdMerge.toInsert.map((item) => ({
          user_id: ctx.user!.id,
          provider_key: item.provider,
          subject_id: item.subjectId,
          detail_path: item.detailPath ?? null,
          media_type: item.mediaType,
          title_snapshot: item.title,
          poster_snapshot: item.posterUrl ?? null,
          year_snapshot: item.year ?? null,
        })),
        { onConflict: "user_id,provider_key,subject_id", ignoreDuplicates: true }
      );
      if (isSchemaMissingError(error)) throw new LibrarySchemaPendingError();
      if (error) throw new Error(error.message);
    }

    if (prMerge.toUpsert.length > 0) {
      const { error } = await ctx.supabase.from("playback_progress").upsert(
        prMerge.toUpsert.map((entry) => ({
          user_id: ctx.user!.id,
          provider_key: entry.item.provider,
          subject_id: entry.item.subjectId,
          detail_path: entry.item.detailPath ?? null,
          media_type: entry.item.mediaType,
          title_snapshot: entry.item.title,
          poster_snapshot: entry.item.posterUrl ?? null,
          season_number: entry.season ?? 0,
          episode_number: entry.episode ?? 0,
          position_seconds: Math.round(entry.positionSeconds),
          duration_seconds: Math.round(entry.durationSeconds),
          completed: Boolean(entry.completed),
          completed_at: entry.completed ? entry.updatedAt : null,
          updated_at: entry.updatedAt,
        })),
        {
          onConflict:
            "user_id,provider_key,subject_id,season_number,episode_number",
        }
      );
      if (isSchemaMissingError(error)) throw new LibrarySchemaPendingError();
      if (error) throw new Error(error.message);
    }

    if (dlMerge.toInsert.length > 0) {
      const { error } = await ctx.supabase.from("download_history").insert(
        dlMerge.toInsert.map((entry) => ({
          user_id: ctx.user!.id,
          provider_key: entry.provider,
          subject_id: entry.subjectId,
          detail_path: entry.detailPath ?? null,
          media_type: entry.mediaType,
          title_snapshot: entry.titleSnapshot,
          season_number: entry.season ?? null,
          episode_number: entry.episode ?? null,
          quality_label: entry.qualityLabel,
          format: entry.format || "MP4",
          size_bytes: entry.sizeBytes ?? null,
          file_name: entry.fileName,
          status: entry.status,
          started_at: entry.startedAt,
          completed_at: entry.completedAt ?? null,
          error_code: entry.errorCode ?? null,
        }))
      );
      if (isSchemaMissingError(error)) throw new LibrarySchemaPendingError();
      if (error) throw new Error(error.message);
    }

    if (prefMerge.shouldUpsert) {
      const { error } = await ctx.supabase.from("user_preferences").upsert(
        {
          user_id: ctx.user.id,
          preferred_quality: prefMerge.merged.preferredQuality,
          subtitle_language: prefMerge.merged.subtitleLanguage,
          subtitle_font_size: prefMerge.merged.subtitleFontSize,
          subtitle_bg_opacity: prefMerge.merged.subtitleBgOpacity,
          autoplay_next: prefMerge.merged.autoplayNext,
          playback_speed: prefMerge.merged.playbackSpeed,
        },
        { onConflict: "user_id" }
      );
      if (isSchemaMissingError(error)) throw new LibrarySchemaPendingError();
      if (error) throw new Error(error.message);
    }

    const updatedSnapshot = await fetchCloudLibrarySnapshot(
      ctx.supabase,
      ctx.user.id
    );

    const summary: MergeSummaryResult = {
      addedWatchlist: wlMerge.toInsert.length,
      addedWatched: wdMerge.toInsert.length,
      mergedProgress: prMerge.toUpsert.length,
      addedDownloads: dlMerge.toInsert.length,
      preferencesUpdated: prefMerge.shouldUpsert,
    };

    return NextResponse.json(
      {
        summary,
        snapshot: updatedSnapshot,
      },
      { headers: NO_STORE }
    );
  } catch (err) {
    if (err instanceof LibrarySchemaPendingError) {
      return NextResponse.json(
        { error: err.message, code: "SCHEMA_PENDING" },
        { status: 503, headers: NO_STORE }
      );
    }
    return NextResponse.json(
      { error: "Unable to merge local library into account." },
      { status: 500, headers: NO_STORE }
    );
  }
}
