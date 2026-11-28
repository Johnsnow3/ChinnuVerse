import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isSchemaMissingError } from "@/lib/library/supabase-repo";
import {
  PRIVATE_NO_STORE,
  requireAuthenticatedSupabase,
} from "@/lib/library/route-helpers";

export const dynamic = "force-dynamic";

const createDownloadHistorySchema = z.object({
  provider: z.enum(["moviebox", "jsmoviebox"]),
  subjectId: z.string().trim().min(1).max(80),
  detailPath: z.string().trim().max(180).optional(),
  mediaType: z.enum(["movie", "series", "unknown"]),
  titleSnapshot: z.string().trim().min(1).max(240),
  season: z.number().int().min(0).max(200).optional(),
  episode: z.number().int().min(0).max(2000).optional(),
  qualityLabel: z.string().trim().max(32),
  format: z.string().trim().max(24).default("MP4"),
  sizeBytes: z.number().min(0).optional(),
  fileName: z.string().trim().min(1).max(240),
  status: z
    .enum([
      "started",
      "downloading",
      "handed_off",
      "completed",
      "failed",
      "cancelled",
    ])
    .default("started"),
  errorCode: z.string().trim().max(64).optional(),
});

const patchDownloadHistorySchema = z.object({
  id: z.string().uuid(),
  status: z.enum([
    "started",
    "downloading",
    "handed_off",
    "completed",
    "failed",
    "cancelled",
  ]),
  errorCode: z.string().trim().max(64).optional(),
});

export async function POST(request: NextRequest) {
  const auth = await requireAuthenticatedSupabase();
  if ("error" in auth) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400, headers: PRIVATE_NO_STORE }
    );
  }

  const parsed = createDownloadHistorySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid download metadata." },
      { status: 400, headers: PRIVATE_NO_STORE }
    );
  }

  const d = parsed.data;
  const { data, error } = await auth.supabase
    .from("download_history")
    .insert({
      user_id: auth.user.id,
      provider_key: d.provider,
      subject_id: d.subjectId,
      detail_path: d.detailPath ?? null,
      media_type: d.mediaType,
      title_snapshot: d.titleSnapshot,
      season_number: d.season ?? null,
      episode_number: d.episode ?? null,
      quality_label: d.qualityLabel,
      format: d.format,
      size_bytes: d.sizeBytes ?? null,
      file_name: d.fileName,
      status: d.status,
      completed_at:
        d.status === "completed" || d.status === "handed_off"
          ? new Date().toISOString()
          : null,
      error_code: d.errorCode ?? null,
    })
    .select("id")
    .single();

  if (isSchemaMissingError(error)) {
    return NextResponse.json(
      { error: "Database schema migrations are pending.", code: "SCHEMA_PENDING" },
      { status: 503, headers: PRIVATE_NO_STORE }
    );
  }
  if (error) {
    return NextResponse.json(
      { error: error.message },
      { status: 400, headers: PRIVATE_NO_STORE }
    );
  }

  return NextResponse.json(
    { ok: true, id: data?.id },
    { headers: PRIVATE_NO_STORE }
  );
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAuthenticatedSupabase();
  if ("error" in auth) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400, headers: PRIVATE_NO_STORE }
    );
  }

  const parsed = patchDownloadHistorySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid download update payload." },
      { status: 400, headers: PRIVATE_NO_STORE }
    );
  }

  const d = parsed.data;
  const { error } = await auth.supabase
    .from("download_history")
    .update({
      status: d.status,
      error_code: d.errorCode ?? null,
      completed_at:
        d.status === "completed" || d.status === "handed_off"
          ? new Date().toISOString()
          : null,
    })
    .eq("id", d.id)
    .eq("user_id", auth.user.id);

  if (isSchemaMissingError(error)) {
    return NextResponse.json(
      { error: "Database schema migrations are pending.", code: "SCHEMA_PENDING" },
      { status: 503, headers: PRIVATE_NO_STORE }
    );
  }
  if (error) {
    return NextResponse.json(
      { error: error.message },
      { status: 400, headers: PRIVATE_NO_STORE }
    );
  }

  return NextResponse.json({ ok: true }, { headers: PRIVATE_NO_STORE });
}

export async function DELETE(request: NextRequest) {
  const auth = await requireAuthenticatedSupabase();
  if ("error" in auth) return auth.error;

  const id = request.nextUrl.searchParams.get("id");
  if (!id || !z.string().uuid().safeParse(id).success) {
    return NextResponse.json(
      { error: "Invalid download history id." },
      { status: 400, headers: PRIVATE_NO_STORE }
    );
  }

  const { error } = await auth.supabase
    .from("download_history")
    .delete()
    .eq("id", id)
    .eq("user_id", auth.user.id);

  if (isSchemaMissingError(error)) {
    return NextResponse.json(
      { error: "Database schema migrations are pending.", code: "SCHEMA_PENDING" },
      { status: 503, headers: PRIVATE_NO_STORE }
    );
  }
  if (error) {
    return NextResponse.json(
      { error: error.message },
      { status: 400, headers: PRIVATE_NO_STORE }
    );
  }

  return NextResponse.json({ ok: true }, { headers: PRIVATE_NO_STORE });
}
