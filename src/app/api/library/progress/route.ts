import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isSchemaMissingError } from "@/lib/library/supabase-repo";
import {
  PRIVATE_NO_STORE,
  requireAuthenticatedSupabase,
} from "@/lib/library/route-helpers";

export const dynamic = "force-dynamic";

const upsertProgressSchema = z.object({
  provider: z.enum(["moviebox", "jsmoviebox"]),
  subjectId: z.string().trim().min(1).max(80),
  detailPath: z.string().trim().max(180).optional(),
  mediaType: z.enum(["movie", "series", "unknown"]),
  title: z.string().trim().min(1).max(240),
  posterUrl: z.string().trim().max(500).optional(),
  season: z.coerce.number().int().min(0).max(200).default(0),
  episode: z.coerce.number().int().min(0).max(2000).default(0),
  positionSeconds: z.coerce.number().min(0).max(100_000),
  durationSeconds: z.coerce.number().min(1).max(100_000),
  completed: z.boolean().default(false),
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

  const parsed = upsertProgressSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid progress payload." },
      { status: 400, headers: PRIVATE_NO_STORE }
    );
  }

  const d = parsed.data;
  const nowIso = new Date().toISOString();

  const { error } = await auth.supabase.from("playback_progress").upsert(
    {
      user_id: auth.user.id,
      provider_key: d.provider,
      subject_id: d.subjectId,
      detail_path: d.detailPath ?? null,
      media_type: d.mediaType,
      title_snapshot: d.title,
      poster_snapshot: d.posterUrl ?? null,
      season_number: d.season,
      episode_number: d.episode,
      position_seconds: Math.round(d.positionSeconds),
      duration_seconds: Math.round(d.durationSeconds),
      completed: d.completed,
      completed_at: d.completed ? nowIso : null,
      updated_at: nowIso,
    },
    {
      onConflict:
        "user_id,provider_key,subject_id,season_number,episode_number",
    }
  );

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

  const sp = request.nextUrl.searchParams;
  const provider = sp.get("provider");
  const subjectId = sp.get("subjectId");
  const season = Number(sp.get("season") || "0");
  const episode = Number(sp.get("episode") || "0");

  if (
    (provider !== "moviebox" && provider !== "jsmoviebox") ||
    !subjectId
  ) {
    return NextResponse.json(
      { error: "Invalid playback progress identifier." },
      { status: 400, headers: PRIVATE_NO_STORE }
    );
  }

  const { error } = await auth.supabase
    .from("playback_progress")
    .delete()
    .eq("user_id", auth.user.id)
    .eq("provider_key", provider)
    .eq("subject_id", subjectId)
    .eq("season_number", Number.isFinite(season) ? season : 0)
    .eq("episode_number", Number.isFinite(episode) ? episode : 0);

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
