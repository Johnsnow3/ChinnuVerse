import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getMovieProviderService } from "@/lib/providers/service";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";

const searchQuerySchema = z.object({
  q: z.string().trim().min(1).max(120),
  type: z.enum(["ALL", "MOVIES", "TV_SERIES"]).default("ALL"),
  page: z.coerce.number().int().min(1).max(50).default(1),
  perPage: z.coerce.number().int().min(1).max(36).default(18),
});

export async function GET(request: NextRequest) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`search:${ip}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many search requests. Please try again shortly." },
      { status: 429 }
    );
  }

  const parsed = searchQuerySchema.safeParse({
    q: request.nextUrl.searchParams.get("q") ?? "",
    type: request.nextUrl.searchParams.get("type") ?? "ALL",
    page: request.nextUrl.searchParams.get("page") ?? 1,
    perPage: request.nextUrl.searchParams.get("perPage") ?? 18,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please provide a valid search query." },
      { status: 400 }
    );
  }

  try {
    const result = await getMovieProviderService().search({
      query: parsed.data.q,
      subjectType: parsed.data.type,
      page: parsed.data.page,
      perPage: parsed.data.perPage,
    });
    return NextResponse.json(result, {
      headers: {
        "Cache-Control": "public, s-maxage=90, stale-while-revalidate=180",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Search providers are temporarily unavailable." },
      { status: 502 }
    );
  }
}
