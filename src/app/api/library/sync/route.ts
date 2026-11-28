import { NextRequest, NextResponse } from "next/server";
import { getServerAuthContext } from "@/lib/supabase/server";
import {
  fetchCloudLibrarySnapshot,
  isSchemaMissingError,
  LibrarySchemaPendingError,
} from "@/lib/library/supabase-repo";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store, max-age=0" };

export async function GET() {
  const ctx = await getServerAuthContext();
  if (!ctx.configured || !ctx.supabase) {
    return NextResponse.json(
      { error: "Supabase not configured" },
      { status: 503, headers: NO_STORE }
    );
  }
  if (!ctx.user) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401, headers: NO_STORE }
    );
  }

  try {
    const snapshot = await fetchCloudLibrarySnapshot(ctx.supabase, ctx.user.id);
    return NextResponse.json(
      {
        profile: ctx.profile,
        snapshot,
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
      { error: "Failed to sync user library." },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const scope = request.nextUrl.searchParams.get("scope");
  if (
    scope !== "watchlist" &&
    scope !== "watched" &&
    scope !== "progress" &&
    scope !== "downloads"
  ) {
    return NextResponse.json(
      { error: "Invalid clear scope." },
      { status: 400, headers: NO_STORE }
    );
  }

  const ctx = await getServerAuthContext();
  if (!ctx.configured || !ctx.supabase) {
    return NextResponse.json(
      { error: "Supabase not configured" },
      { status: 503, headers: NO_STORE }
    );
  }
  if (!ctx.user) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401, headers: NO_STORE }
    );
  }

  const tableMap = {
    watchlist: "watchlist_items",
    watched: "watched_items",
    progress: "playback_progress",
    downloads: "download_history",
  } as const;

  const { error } = await ctx.supabase
    .from(tableMap[scope])
    .delete()
    .eq("user_id", ctx.user.id);

  if (isSchemaMissingError(error)) {
    return NextResponse.json(
      { error: "Database schema migrations are pending.", code: "SCHEMA_PENDING" },
      { status: 503, headers: NO_STORE }
    );
  }
  if (error) {
    return NextResponse.json(
      { error: error.message },
      { status: 500, headers: NO_STORE }
    );
  }

  return NextResponse.json({ ok: true, cleared: scope }, { headers: NO_STORE });
}
