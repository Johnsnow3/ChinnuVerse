import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { validateAllowedMediaUrl } from "@/lib/security/url-guard";
import { convertSrtToVtt } from "@/lib/subtitles/srt-to-vtt";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

const paramsSchema = z.object({
  url: z.string().min(1).max(2048),
  offsetMs: z.coerce.number().int().min(-15_000).max(15_000).default(0),
});

async function fetchAllowlistedSingle(
  initialUrl: string,
  maxRedirects = 2
): Promise<string> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const check = validateAllowedMediaUrl(currentUrl);
    if (!check.valid || !check.url) {
      throw new Error(check.reason || "Forbidden subtitle target");
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8500);
    try {
      const res = await fetch(check.url.toString(), {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        cache: "no-store",
        headers: { "User-Agent": "ChinnuVerse-Subtitles/1.0" },
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        if (!location) throw new Error("Redirect missing Location");
        currentUrl = new URL(location, check.url).toString();
        continue;
      }

      if (!res.ok) {
        throw new Error(`Subtitle upstream returned HTTP ${res.status}`);
      }

      const contentLength = Number(res.headers.get("content-length") || "0");
      if (contentLength > 5 * 1024 * 1024) {
        throw new Error("Subtitle file exceeds 5MB limit");
      }

      const text = await res.text();
      if (text.length > 5 * 1024 * 1024) {
        throw new Error("Subtitle payload exceeds 5MB limit");
      }
      return text;
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error("Too many subtitle redirects");
}

async function fetchAllowlistedSubtitle(initialUrl: string): Promise<string> {
  try {
    return await fetchAllowlistedSingle(initialUrl);
  } catch (outerErr) {
    // If relay proxy URL wraps an allowlisted direct CDN target (`?url=...`), fall back server-side
    const parsed = validateAllowedMediaUrl(initialUrl);
    const nested = parsed.url?.searchParams.get("url");
    if (nested && nested !== initialUrl && validateAllowedMediaUrl(nested).valid) {
      return await fetchAllowlistedSingle(nested);
    }
    throw outerErr;
  }
}

export async function GET(request: NextRequest) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`subtitles:${ip}`, 90, 60_000);
  if (!rl.allowed) {
    return new NextResponse("Too many subtitle requests", { status: 429 });
  }

  const parsed = paramsSchema.safeParse({
    url: request.nextUrl.searchParams.get("url") ?? "",
    offsetMs: request.nextUrl.searchParams.get("offsetMs") ?? 0,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid subtitle request parameters." },
      { status: 400 }
    );
  }

  const validation = validateAllowedMediaUrl(parsed.data.url);
  if (!validation.valid) {
    return NextResponse.json(
      { error: "Subtitle URL rejected by allowlist policy." },
      { status: 403 }
    );
  }

  try {
    const rawSrt = await fetchAllowlistedSubtitle(parsed.data.url);
    const vtt = convertSrtToVtt(rawSrt, parsed.data.offsetMs);
    return new NextResponse(vtt, {
      status: 200,
      headers: {
        "Content-Type": "text/vtt; charset=utf-8",
        "Cache-Control": "private, no-store, max-age=0",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Subtitles unavailable for this track." },
      { status: 502 }
    );
  }
}
