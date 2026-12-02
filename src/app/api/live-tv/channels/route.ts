import { NextRequest, NextResponse } from "next/server";
import { getLiveTvService, LiveTvUpstreamError } from "@/lib/live-tv/service";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`live-tv-channels:${ip}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many Live TV catalogue requests. Please wait a moment." },
      { status: 429 }
    );
  }

  const sp = request.nextUrl.searchParams;
  const rawVersion = sp.get("version");
  const version = rawVersion === "v2" ? "v2" : "v1";
  const category = sp.get("category") ?? undefined;
  const lang = sp.get("lang") ?? undefined;
  const tag = sp.get("tag") ?? undefined;
  const q = sp.get("q") ?? undefined;

  try {
    const payload = await getLiveTvService().getCatalogue({
      version,
      category,
      lang,
      tag,
      q,
    });
    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "public, max-age=60, stale-while-revalidate=240",
      },
    });
  } catch (err) {
    if (err instanceof LiveTvUpstreamError) {
      return NextResponse.json(
        { error: err.message, code: err.code, version },
        { status: err.statusCode }
      );
    }
    return NextResponse.json(
      { error: "Unable to load Live TV channels right now.", version },
      { status: 502 }
    );
  }
}
