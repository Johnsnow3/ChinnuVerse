import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerAuthContext } from "@/lib/supabase/server";
import { isSchemaMissingError } from "@/lib/library/supabase-repo";

export const PRIVATE_NO_STORE = {
  "Cache-Control": "private, no-store, max-age=0",
};

const listItemBodySchema = z.object({
  provider: z.enum(["moviebox", "jsmoviebox"]),
  subjectId: z.string().trim().min(1).max(80),
  detailPath: z.string().trim().max(180).optional(),
  mediaType: z.enum(["movie", "series", "unknown"]),
  title: z.string().trim().min(1).max(240),
  posterUrl: z.string().trim().max(500).optional(),
  year: z.number().int().min(1850).max(2100).optional(),
  rating: z.number().min(0).max(10).optional(),
});

const removeItemSchema = z.object({
  provider: z.enum(["moviebox", "jsmoviebox"]),
  subjectId: z.string().trim().min(1).max(80),
});

export async function requireAuthenticatedSupabase() {
  const ctx = await getServerAuthContext();
  if (!ctx.configured || !ctx.supabase) {
    return {
      error: NextResponse.json(
        { error: "Supabase authentication is not configured." },
        { status: 503, headers: PRIVATE_NO_STORE }
      ),
    };
  }
  if (!ctx.user) {
    return {
      error: NextResponse.json(
        { error: "Authentication required." },
        { status: 401, headers: PRIVATE_NO_STORE }
      ),
    };
  }
  return { supabase: ctx.supabase, user: ctx.user, profile: ctx.profile };
}

export async function handleListUpsert(
  request: NextRequest,
  table: "watchlist_items" | "watched_items"
) {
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

  const parsed = listItemBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid title metadata." },
      { status: 400, headers: PRIVATE_NO_STORE }
    );
  }

  const d = parsed.data;
  const row: Record<string, unknown> = {
    user_id: auth.user.id,
    provider_key: d.provider,
    subject_id: d.subjectId,
    detail_path: d.detailPath ?? null,
    media_type: d.mediaType,
    title_snapshot: d.title,
    poster_snapshot: d.posterUrl ?? null,
    year_snapshot: d.year ?? null,
  };
  if (table === "watchlist_items") {
    row.rating_snapshot = d.rating ?? null;
  }

  const { error } = await auth.supabase
    .from(table)
    .upsert(row, { onConflict: "user_id,provider_key,subject_id" });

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

export async function handleListDelete(
  request: NextRequest,
  table: "watchlist_items" | "watched_items"
) {
  const auth = await requireAuthenticatedSupabase();
  if ("error" in auth) return auth.error;

  const sp = request.nextUrl.searchParams;
  const parsed = removeItemSchema.safeParse({
    provider: sp.get("provider"),
    subjectId: sp.get("subjectId"),
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid provider or subjectId." },
      { status: 400, headers: PRIVATE_NO_STORE }
    );
  }

  const { error } = await auth.supabase
    .from(table)
    .delete()
    .eq("user_id", auth.user.id)
    .eq("provider_key", parsed.data.provider)
    .eq("subject_id", parsed.data.subjectId);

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
