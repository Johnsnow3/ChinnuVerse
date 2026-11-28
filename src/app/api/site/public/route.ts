import { NextResponse } from "next/server";
import { getPublicSiteConfig } from "@/lib/site/config";

export const dynamic = "force-dynamic";

export async function GET() {
  const cfg = await getPublicSiteConfig();
  return NextResponse.json(cfg, {
    headers: {
      "Cache-Control": "public, max-age=15, stale-while-revalidate=30",
    },
  });
}
