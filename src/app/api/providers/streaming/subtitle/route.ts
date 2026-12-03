import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { convertSrtToVtt } from "@/lib/subtitles/srt-to-vtt";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import {
  validateUpstreamHttpsUrl,
  verifyRelayToken,
} from "@/features/provider-streaming/server/stream-security";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  t: z.string().min(1).max(8192),
  offsetMs: z.coerce.number().int().min(-15_000).max(15_000).default(0),
});

export async function GET(request: NextRequest) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`streaming-subs:${ip}`, 120, 60_000);
  if (!rl.allowed) {
    return new NextResponse("Too many subtitle requests", { status: 429 });
  }

  const parsed = querySchema.safeParse({
    t: request.nextUrl.searchParams.get("t") ?? "",
    offsetMs: request.nextUrl.searchParams.get("offsetMs") ?? 0,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid subtitle request parameters." },
      { status: 400 }
    );
  }

  const verified = verifyRelayToken(parsed.data.t, ["v"]);
  if (!verified.valid) {
    return NextResponse.json(
      { error: "Subtitle token rejected or expired." },
      { status: 403 }
    );
  }

  let currentUrl = verified.payload.u;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);

  try {
    for (let hop = 0; hop <= 2; hop++) {
      const check = validateUpstreamHttpsUrl(currentUrl);
      if (!check.valid || !check.url) {
        return NextResponse.json(
          { error: "Subtitle URL blocked by policy." },
          { status: 403 }
        );
      }

      const res = await fetch(check.url.toString(), {
        method: "GET",
        redirect: "manual",
        cache: "no-store",
        headers: {
          "User-Agent": "ChinnuVerse-Subtitles/1.0",
          ...(verified.payload.h ?? {}),
        },
        signal: controller.signal,
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        if (!location) break;
        const resolved = new URL(location, check.url).toString();
        if (!validateUpstreamHttpsUrl(resolved).valid) {
          return NextResponse.json(
            { error: "Subtitle redirect blocked by policy." },
            { status: 403 }
          );
        }
        currentUrl = resolved;
        continue;
      }

      if (!res.ok) {
        return NextResponse.json(
          { error: `Subtitle upstream returned HTTP ${res.status}` },
          { status: 502 }
        );
      }

      const len = Number(res.headers.get("content-length") || "0");
      if (len > 5 * 1024 * 1024) {
        return NextResponse.json(
          { error: "Subtitle file exceeds limit." },
          { status: 502 }
        );
      }

      const rawText = await res.text();
      if (rawText.length > 5 * 1024 * 1024) {
        return NextResponse.json(
          { error: "Subtitle payload exceeds limit." },
          { status: 502 }
        );
      }

      const vtt = convertSrtToVtt(rawText, parsed.data.offsetMs);
      return new NextResponse(vtt, {
        status: 200,
        headers: {
          "Content-Type": "text/vtt; charset=utf-8",
          "Cache-Control": "private, no-store, max-age=0",
        },
      });
    }

    return NextResponse.json(
      { error: "Unable to resolve subtitle track." },
      { status: 502 }
    );
  } catch {
    return NextResponse.json(
      { error: "Subtitles unavailable for this track." },
      { status: 502 }
    );
  } finally {
    clearTimeout(timer);
  }
}
