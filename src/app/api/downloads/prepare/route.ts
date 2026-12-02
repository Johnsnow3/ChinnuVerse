import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isCurrentRequestAdmin } from "@/lib/admin/auth";
import { getMovieProviderService } from "@/lib/providers/service";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { validateAllowedMediaUrl, redactEndpointLabel } from "@/lib/security/url-guard";
import { buildSanitizedDownloadFilename } from "@/lib/downloads/history-store";
import { getPublicSiteConfig } from "@/lib/site/config";

export const dynamic = "force-dynamic";

const prepareSchema = z.object({
  provider: z.enum(["moviebox", "jsmoviebox"]).optional(),
  subjectId: z.string().trim().min(1).max(64),
  detailPath: z.string().trim().min(1).max(160),
  season: z.coerce.number().int().min(0).max(100).default(0),
  episode: z.coerce.number().int().min(0).max(500).default(0),
  quality: z.coerce.number().int().min(144).max(4320),
});

/**
 * Surgically updates `name` and `quality` on `/api/proxy-download` URLs WITHOUT
 * decoding or re-serializing the outer signed `url=` query parameter bytes.
 */
function attachSanitizedNameIfRelay(
  rawUrl: string,
  filenameWithoutExt: string,
  qualityLabel: string
): string {
  try {
    const qIdx = rawUrl.indexOf("?");
    if (qIdx === -1) return rawUrl;
    const basePart = rawUrl.slice(0, qIdx);
    if (!basePart.includes("/api/proxy-download")) return rawUrl;

    const hashIdx = rawUrl.indexOf("#", qIdx);
    const rawQuery =
      hashIdx === -1 ? rawUrl.slice(qIdx + 1) : rawUrl.slice(qIdx + 1, hashIdx);
    const hashSuffix = hashIdx === -1 ? "" : rawUrl.slice(hashIdx);

    const encodedName = encodeURIComponent(filenameWithoutExt);
    const encodedQuality = encodeURIComponent(qualityLabel);

    let hasName = false;
    let hasQuality = false;
    const preservedSegments = rawQuery
      .split("&")
      .filter(Boolean)
      .map((segment) => {
        const eqIdx = segment.indexOf("=");
        const rawKey = eqIdx === -1 ? segment : segment.slice(0, eqIdx);
        if (rawKey === "name") {
          hasName = true;
          return `name=${encodedName}`;
        }
        if (rawKey === "quality") {
          hasQuality = true;
          return `quality=${encodedQuality}`;
        }
        return segment;
      });

    if (!hasName) preservedSegments.push(`name=${encodedName}`);
    if (!hasQuality) preservedSegments.push(`quality=${encodedQuality}`);

    return `${basePart}?${preservedSegments.join("&")}${hashSuffix}`;
  } catch {
    return rawUrl;
  }
}

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`download-prepare:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many download requests. Please wait a moment." },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const parsed = prepareSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid download preparation parameters." },
      { status: 400 }
    );
  }

  const { subjectId, detailPath, season, episode, quality } = parsed.data;
  const activePrimaryProvider = "jsmoviebox" as const;

  const siteCfg = await getPublicSiteConfig();
  if (!siteCfg.featureFlags.downloads_enabled) {
    return NextResponse.json(
      { error: "Downloads are currently disabled by site policy." },
      { status: 403 }
    );
  }

  const service = getMovieProviderService();
  const isAdmin = await isCurrentRequestAdmin();

  try {
    const [details, bundle] = await Promise.all([
      service.getDetails(subjectId, activePrimaryProvider),
      service.getMediaBundle({
        subjectId,
        detailPath,
        season,
        episode,
        preferredProvider: activePrimaryProvider,
        allowFallback: false,
      }),
    ]);

    if (details.isForbidden || !details.hasResource || !bundle.hasResource) {
      return NextResponse.json(
        { error: "Downloads are not authorized or available for this title." },
        { status: 403 }
      );
    }

    const match = bundle.downloads.find(
      (d) => !d.vipLocked && d.isAvailable && d.quality === quality
    );

    if (!match) {
      return NextResponse.json(
        {
          error:
            "Requested download quality is locked or unavailable from the provider.",
        },
        { status: 404 }
      );
    }

    const urlCheck = validateAllowedMediaUrl(match.url);
    if (!urlCheck.valid) {
      return NextResponse.json(
        { error: "Download URL rejected by security allowlist." },
        { status: 403 }
      );
    }

    const filename = buildSanitizedDownloadFilename({
      title: details.title,
      year: details.year,
      mediaType: details.mediaType,
      season: season || undefined,
      episode: episode || undefined,
      qualityLabel: match.label,
      format: match.format,
    });

    const baseName = filename.replace(/\.[^.]+$/, "");
    const deliveryUrl = attachSanitizedNameIfRelay(
      match.url,
      baseName,
      match.label
    );

    const baseResponse = {
      authorized: true,
      filename,
      qualityLabel: match.label,
      format: match.format,
      sizeBytes: match.sizeBytes,
      deliveryUrl,
    };

    const payload = isAdmin
      ? {
          ...baseResponse,
          provider: bundle.provider,
          fallbackUsed: false,
          endpointLabel: redactEndpointLabel(deliveryUrl),
        }
      : baseResponse;

    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "private, no-store, max-age=0",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to authorize or prepare download right now." },
      { status: 502 }
    );
  }
}
