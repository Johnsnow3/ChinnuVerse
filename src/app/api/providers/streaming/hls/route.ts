import { NextRequest, NextResponse } from "next/server";
import { rewriteHlsManifest } from "@/features/provider-streaming/server/hls-rewriter";
import {
  validateUpstreamHttpsUrl,
  verifyRelayToken,
} from "@/features/provider-streaming/server/stream-security";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

const MAX_MANIFEST_BYTES = 5 * 1024 * 1024;
const MAX_SEGMENT_BYTES = 48 * 1024 * 1024;
const MAX_REDIRECTS = 3;

function inferSegmentContentType(urlString: string, upstreamType: string | null): string {
  try {
    const pathname = new URL(urlString).pathname.toLowerCase();
    if (pathname.endsWith(".key")) return "application/octet-stream";
    if (pathname.endsWith(".aac")) return "audio/aac";
    if (pathname.endsWith(".mp4") || pathname.endsWith(".m4s") || pathname.endsWith(".m4a")) {
      return "video/mp4";
    }
    if (pathname.endsWith(".vtt")) return "text/vtt; charset=utf-8";
    // Provider CDNs wrap MPEG-TS packets inside .ts, .jpg, or .js paths
    if (pathname.endsWith(".ts") || pathname.endsWith(".jpg") || pathname.endsWith(".js")) {
      return "video/mp2t";
    }
  } catch {
    // ignore
  }
  if (upstreamType && !upstreamType.startsWith("image/") && !upstreamType.includes("javascript")) {
    return upstreamType;
  }
  return "video/mp2t";
}

export async function GET(request: NextRequest) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`streaming-hls:${ip}`, 600, 60_000);
  if (!rl.allowed) {
    return new NextResponse("Too many HLS relay requests", { status: 429 });
  }

  const token = request.nextUrl.searchParams.get("t") ?? "";
  const verified = verifyRelayToken(token, ["m", "s"]);
  if (!verified.valid) {
    return NextResponse.json(
      { error: "Invalid or expired stream relay token." },
      { status: 403, headers: { "Cache-Control": "private, no-store, max-age=0" } }
    );
  }

  const { payload } = verified;
  let currentUrl = payload.u;

  const controller = new AbortController();
  const timeoutMs = payload.k === "s" ? 25_000 : 12_000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onParentAbort = () => controller.abort();
  request.signal.addEventListener("abort", onParentAbort, { once: true });

  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const targetCheck = validateUpstreamHttpsUrl(currentUrl);
      if (!targetCheck.valid || !targetCheck.url) {
        return NextResponse.json(
          { error: "Upstream target blocked by SSRF guard." },
          { status: 403 }
        );
      }

      const fetchHeaders: Record<string, string> = {
        ...(payload.h ?? {}),
      };
      const rangeHeader = request.headers.get("range");
      if (rangeHeader && payload.k === "s") {
        fetchHeaders.Range = rangeHeader;
      }

      const res = await fetch(targetCheck.url.toString(), {
        method: "GET",
        redirect: "manual",
        headers: fetchHeaders,
        cache: "no-store",
        signal: controller.signal,
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        if (!location) {
          return NextResponse.json(
            { error: "Upstream redirect missing target." },
            { status: 502 }
          );
        }
        const resolvedRedirect = new URL(location, targetCheck.url).toString();
        const redirectCheck = validateUpstreamHttpsUrl(resolvedRedirect);
        if (!redirectCheck.valid) {
          return NextResponse.json(
            { error: "Upstream redirect blocked by security policy." },
            { status: 403 }
          );
        }
        currentUrl = resolvedRedirect;
        continue;
      }

      if (!res.ok) {
        return NextResponse.json(
          { error: `Upstream media host returned HTTP ${res.status}.` },
          { status: res.status === 404 ? 404 : 502 }
        );
      }

      const contentLength = Number(res.headers.get("content-length") || "0");
      const maxAllowed = payload.k === "m" ? MAX_MANIFEST_BYTES : MAX_SEGMENT_BYTES;
      if (contentLength > maxAllowed) {
        return NextResponse.json(
          { error: "Upstream media payload exceeds size policy." },
          { status: 502 }
        );
      }

      if (payload.k === "m") {
        const text = await res.text();
        if (text.length > MAX_MANIFEST_BYTES) {
          return NextResponse.json(
            { error: "Manifest exceeds max allowed size." },
            { status: 502 }
          );
        }
        if (!text.includes("#EXTM3U")) {
          return NextResponse.json(
            { error: "Upstream did not return a valid HLS playlist." },
            { status: 502 }
          );
        }

        const rewritten = rewriteHlsManifest({
          manifestText: text,
          baseUrl: currentUrl,
          headers: payload.h,
        });

        return new NextResponse(rewritten, {
          status: 200,
          headers: {
            "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
            "Cache-Control": "private, no-store, max-age=0",
          },
        });
      }

      // Segment / decryption key streaming pass-through
      const headers = new Headers();
      headers.set(
        "Content-Type",
        inferSegmentContentType(currentUrl, res.headers.get("content-type"))
      );
      headers.set("Cache-Control", "private, max-age=300");
      if (contentLength > 0) {
        headers.set("Content-Length", String(contentLength));
      }
      const contentRange = res.headers.get("content-range");
      if (contentRange) headers.set("Content-Range", contentRange);
      const acceptRanges = res.headers.get("accept-ranges");
      if (acceptRanges) headers.set("Accept-Ranges", acceptRanges);

      return new NextResponse(res.body, {
        status: res.status,
        headers,
      });
    }

    return NextResponse.json(
      { error: "Too many upstream media redirects." },
      { status: 502 }
    );
  } catch (err) {
    if (request.signal.aborted) {
      return new NextResponse(null, { status: 499 });
    }
    const isTimeout = err instanceof DOMException && err.name === "AbortError";
    return NextResponse.json(
      { error: isTimeout ? "Upstream media request timed out." : "Upstream media relay failed." },
      { status: isTimeout ? 504 : 502 }
    );
  } finally {
    clearTimeout(timer);
    request.signal.removeEventListener("abort", onParentAbort);
  }
}
