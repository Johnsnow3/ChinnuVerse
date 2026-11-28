import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getMovieProviderService } from "@/lib/providers/service";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";

const querySchema = z.object({
  q: z.string().trim().min(1).max(100),
  perPage: z.coerce.number().int().min(1).max(15).default(8),
});

export async function GET(request: NextRequest) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`suggestions:${ip}`, 90, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many suggestion requests. Please slow down." },
      { status: 429 }
    );
  }

  const parsed = querySchema.safeParse({
    q: request.nextUrl.searchParams.get("q") ?? "",
    perPage: request.nextUrl.searchParams.get("perPage") ?? 8,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { items: [], error: "Invalid query" },
      { status: 400 }
    );
  }

  try {
    const items = await getMovieProviderService().getSuggestions(
      parsed.data.q,
      parsed.data.perPage
    );
    return NextResponse.json(
      { items },
      {
        headers: {
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120",
        },
      }
    );
  } catch {
    return NextResponse.json(
      { items: [], error: "Unable to load search suggestions right now." },
      { status: 502 }
    );
  }
}
