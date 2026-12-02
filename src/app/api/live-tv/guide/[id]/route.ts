import { NextRequest, NextResponse } from "next/server";
import { isValidLiveTvChannelId } from "@/lib/live-tv/security";
import { getLiveTvService } from "@/lib/live-tv/service";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`live-tv-guide:${ip}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many guide requests. Please wait a moment." },
      { status: 429 }
    );
  }

  const { id } = await context.params;
  if (!isValidLiveTvChannelId(id)) {
    return NextResponse.json(
      { error: "Invalid channel identifier.", code: "BAD_CHANNEL_ID" },
      { status: 400 }
    );
  }

  const rawVersion = request.nextUrl.searchParams.get("version");
  const version = rawVersion === "v2" ? "v2" : "v1";

  const guide = await getLiveTvService().getGuide(id, version);
  return NextResponse.json(guide, {
    headers: {
      "Cache-Control": "public, max-age=30",
    },
  });
}
