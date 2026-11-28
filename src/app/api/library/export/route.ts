import { NextResponse } from "next/server";
import {
  fetchCloudLibrarySnapshot,
  LibrarySchemaPendingError,
} from "@/lib/library/supabase-repo";
import {
  PRIVATE_NO_STORE,
  requireAuthenticatedSupabase,
} from "@/lib/library/route-helpers";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAuthenticatedSupabase();
  if ("error" in auth) return auth.error;

  try {
    const snapshot = await fetchCloudLibrarySnapshot(
      auth.supabase,
      auth.user.id
    );

    const payload = {
      exportedAt: new Date().toISOString(),
      service: "ChinnuVerse",
      account: {
        email: auth.profile?.email ?? null,
        displayName: auth.profile?.displayName ?? "Member",
      },
      ...snapshot,
    };

    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": 'attachment; filename="chinnuverse-library-export.json"',
        ...PRIVATE_NO_STORE,
      },
    });
  } catch (err) {
    if (err instanceof LibrarySchemaPendingError) {
      return NextResponse.json(
        { error: err.message, code: "SCHEMA_PENDING" },
        { status: 503, headers: PRIVATE_NO_STORE }
      );
    }
    return NextResponse.json(
      { error: "Unable to export library right now." },
      { status: 500, headers: PRIVATE_NO_STORE }
    );
  }
}
