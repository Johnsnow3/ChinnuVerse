import { NextRequest, NextResponse } from "next/server";
import { isValidLiveTvChannelId } from "@/lib/live-tv/security";
import { getLiveTvService, LiveTvUpstreamError } from "@/lib/live-tv/service";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`live-tv-resolve:${ip}`, 45, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many stream resolution requests. Please wait a moment." },
      {
        status: 429,
        headers: { "Cache-Control": "private, no-store, max-age=0" },
      }
    );
  }

  const { id } = await context.params;
  if (!isValidLiveTvChannelId(id)) {
    return NextResponse.json(
      { error: "Invalid Live TV channel identifier.", code: "BAD_CHANNEL_ID" },
      {
        status: 400,
        headers: { "Cache-Control": "private, no-store, max-age=0" },
      }
    );
  }

  const rawVersion = request.nextUrl.searchParams.get("version");
  const version = rawVersion === "v2" ? "v2" : "v1";

  try {
    const resolved = await getLiveTvService().resolveChannel(id, version);
    return NextResponse.json(resolved, {
      headers: {
        "Cache-Control": "private, no-store, max-age=0",
      },
    });
  } catch (err) {
    if (err instanceof LiveTvUpstreamError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        {
          status: err.statusCode,
          headers: { "Cache-Control": "private, no-store, max-age=0" },
        }
      );
    }
    return NextResponse.json(
      { error: "Unable to resolve channel stream right now." },
      {
        status: 502,
        headers: { "Cache-Control": "private, no-store, max-age=0" },
      }
    );
  }
}
