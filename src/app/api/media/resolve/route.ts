import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isCurrentRequestAdmin } from "@/lib/admin/auth";
import { getMovieProviderService } from "@/lib/providers/service";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { redactEndpointLabel } from "@/lib/security/url-guard";

export const dynamic = "force-dynamic";

const resolveSchema = z.object({
  subjectId: z.string().trim().min(1).max(64),
  detailPath: z.string().trim().min(1).max(160),
  season: z.coerce.number().int().min(0).max(100).default(0),
  episode: z.coerce.number().int().min(0).max(500).default(0),
});

export async function GET(request: NextRequest) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`media-resolve:${ip}`, 45, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many playback resolution requests. Please wait a moment." },
      { status: 429 }
    );
  }

  const parsed = resolveSchema.safeParse({
    subjectId: request.nextUrl.searchParams.get("subjectId") ?? "",
    detailPath: request.nextUrl.searchParams.get("detailPath") ?? "",
    season: request.nextUrl.searchParams.get("season") ?? 0,
    episode: request.nextUrl.searchParams.get("episode") ?? 0,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid media resolution parameters." },
      { status: 400 }
    );
  }

  try {
    const [bundle, isAdmin] = await Promise.all([
      getMovieProviderService().getMediaBundle({
        subjectId: parsed.data.subjectId,
        detailPath: parsed.data.detailPath,
        season: parsed.data.season,
        episode: parsed.data.episode,
        allowFallback: false,
      }),
      isCurrentRequestAdmin(),
    ]);

    const firstStream = bundle.streams[0];
    const basePayload = {
      subjectId: bundle.subjectId,
      detailPath: bundle.detailPath,
      season: bundle.season,
      episode: bundle.episode,
      hasResource: bundle.hasResource,
      streams: bundle.streams,
      downloads: bundle.downloads,
      captions: bundle.captions,
      limited: bundle.limited,
    };

    const payload = isAdmin
      ? {
          ...basePayload,
          provider: bundle.provider,
          fallbackUsed: false,
          diagnostics: {
            provider: bundle.provider,
            endpoint: firstStream ? redactEndpointLabel(firstStream.url) : null,
            apiStatus: 200,
            hasResource: bundle.hasResource,
            sourceCount: bundle.streams.length,
            downloadCount: bundle.downloads.length,
            availableQualities: bundle.streams.map((s) => s.label),
            fallbackDecision: "primary_only",
          },
        }
      : basePayload;

    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "private, no-store, max-age=0",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to resolve playback stream right now." },
      { status: 502 }
    );
  }
}
