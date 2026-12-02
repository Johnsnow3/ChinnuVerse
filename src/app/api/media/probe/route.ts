import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isCurrentRequestAdmin } from "@/lib/admin/auth";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import {
  redactEndpointLabel,
  validateAllowedMediaUrl,
} from "@/lib/security/url-guard";

export const dynamic = "force-dynamic";

const probeSchema = z.object({
  url: z.string().trim().min(1).max(4096),
});

export interface PublicMediaProbeReport {
  ok: boolean;
  expiredLikely: boolean;
  retryable: boolean;
}

export interface MediaProbeReport extends PublicMediaProbeReport {
  statusCode: number | null;
  contentType: string | null;
  contentLength: string | null;
  acceptRanges: string | null;
  contentRange: string | null;
  redirectCount: number;
  host: string;
  endpointLabel: string;
  elapsedMs: number;
  upstreamError?: string;
}

function buildProbeResponse(isAdmin: boolean, report: MediaProbeReport) {
  const payload: MediaProbeReport | PublicMediaProbeReport = isAdmin
    ? report
    : {
        ok: report.ok,
        expiredLikely: report.expiredLikely,
        retryable: report.retryable,
      };
  return NextResponse.json(payload, {
    headers: { "Cache-Control": "private, no-store, max-age=0" },
  });
}

/**
 * Lightweight 1-byte Range diagnostic probe for allowlisted media URLs.
 * Never buffers media payloads in memory and restricts technical host/header diagnostics to admins.
 */
export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`media-probe:${ip}`, 45, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many media diagnostic probes." },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = probeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid media URL." }, { status: 400 });
  }

  const isAdmin = await isCurrentRequestAdmin();
  const started = Date.now();
  let currentUrl = parsed.data.url;
  let redirectCount = 0;

  for (let hop = 0; hop <= 2; hop++) {
    const check = validateAllowedMediaUrl(currentUrl);
    if (!check.valid || !check.url) {
      return NextResponse.json(
        {
          error: check.reason || "Media URL rejected by allowlist.",
        },
        { status: 403 }
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const res = await fetch(currentUrl, {
        method: "GET",
        redirect: "manual",
        cache: "no-store",
        signal: controller.signal,
        headers: {
          Range: "bytes=0-1",
          "User-Agent": "ChinnuVerse-MediaProbe/1.0",
        },
      });

      if (res.status >= 300 && res.status < 400) {
        await res.body?.cancel().catch(() => {});
        const location = res.headers.get("location");
        if (!location) {
          return buildProbeResponse(isAdmin, {
            ok: false,
            statusCode: res.status,
            contentType: res.headers.get("content-type"),
            contentLength: res.headers.get("content-length"),
            acceptRanges: res.headers.get("accept-ranges"),
            contentRange: res.headers.get("content-range"),
            redirectCount,
            host: check.url.hostname,
            endpointLabel: redactEndpointLabel(currentUrl),
            elapsedMs: Date.now() - started,
            expiredLikely: false,
            retryable: false,
            upstreamError: "Redirect missing Location header",
          });
        }
        currentUrl = new URL(location, currentUrl).toString();
        redirectCount += 1;
        continue;
      }

      const contentType = res.headers.get("content-type");
      const contentLength = res.headers.get("content-length");
      const acceptRanges = res.headers.get("accept-ranges");
      const contentRange = res.headers.get("content-range");
      await res.body?.cancel().catch(() => {});

      const isVideoContent =
        !contentType ||
        contentType.toLowerCase().includes("video/") ||
        contentType.toLowerCase().includes("application/octet-stream");
      const ok = (res.status === 200 || res.status === 206) && isVideoContent;
      const expiredLikely =
        res.status === 401 || res.status === 403 || res.status === 410;
      const retryable = !ok && (res.status >= 500 || res.status === 429);

      return buildProbeResponse(isAdmin, {
        ok,
        statusCode: res.status,
        contentType,
        contentLength,
        acceptRanges,
        contentRange,
        redirectCount,
        host: check.url.hostname,
        endpointLabel: redactEndpointLabel(currentUrl),
        elapsedMs: Date.now() - started,
        expiredLikely,
        retryable,
        upstreamError: ok
          ? undefined
          : !isVideoContent
            ? `Unexpected content-type: ${contentType}`
            : `Upstream returned HTTP ${res.status}`,
      });
    } catch (err) {
      return buildProbeResponse(isAdmin, {
        ok: false,
        statusCode: null,
        contentType: null,
        contentLength: null,
        acceptRanges: null,
        contentRange: null,
        redirectCount,
        host: check.url.hostname,
        endpointLabel: redactEndpointLabel(currentUrl),
        elapsedMs: Date.now() - started,
        expiredLikely: false,
        retryable: true,
        upstreamError:
          err instanceof Error && err.name === "AbortError"
            ? "Probe timed out waiting for upstream media host"
            : "Upstream media host did not respond",
      });
    } finally {
      clearTimeout(timer);
    }
  }

  return buildProbeResponse(isAdmin, {
    ok: false,
    statusCode: null,
    contentType: null,
    contentLength: null,
    acceptRanges: null,
    contentRange: null,
    redirectCount,
    host: "unknown",
    endpointLabel: "[too-many-redirects]",
    elapsedMs: Date.now() - started,
    expiredLikely: false,
    retryable: false,
    upstreamError: "Too many media redirects",
  });
}
