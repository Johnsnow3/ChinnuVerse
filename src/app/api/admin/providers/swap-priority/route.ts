import { NextRequest, NextResponse } from "next/server";
import { ADMIN_NO_STORE, requireAdminApiAccess } from "@/lib/admin/auth";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const auth = await requireAdminApiAccess(request, {
    rateLimitKey: "providers-swap",
    limit: 20,
  });
  if ("error" in auth) return auth.error;

  return NextResponse.json(
    {
      error:
        "Provider priority swapping is disabled. ChinnuVerse uses JSMovieBox API exclusively.",
      code: "SINGLE_PROVIDER_ENFORCED",
    },
    { status: 400, headers: ADMIN_NO_STORE }
  );
}
