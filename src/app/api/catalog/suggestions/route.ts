import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getMovieProviderService } from "@/lib/providers/service";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import type { SearchSuggestionItem } from "@/types/provider";

const querySchema = z.object({
  q: z.string().trim().min(1).max(100),
  perPage: z.coerce.number().int().min(1).max(15).default(8),
  rich: z.enum(["0", "1"]).optional().default("0"),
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
    rich: request.nextUrl.searchParams.get("rich") ?? "0",
  });

  if (!parsed.success) {
    return NextResponse.json(
      { items: [], error: "Invalid query" },
      { status: 400 }
    );
  }

  const service = getMovieProviderService();

  try {
    if (parsed.data.rich === "1") {
      const limit = Math.min(parsed.data.perPage, 8);
      const [searchRes, suggestRes] = await Promise.allSettled([
        service.search({
          query: parsed.data.q,
          subjectType: "ALL",
          page: 1,
          perPage: limit,
        }),
        service.getSuggestions(parsed.data.q, limit),
      ]);

      if (
        searchRes.status === "rejected" &&
        suggestRes.status === "rejected"
      ) {
        throw searchRes.reason;
      }

      const merged: SearchSuggestionItem[] = [];
      const seenSubjects = new Set<string>();
      const seenTitles = new Set<string>();

      if (searchRes.status === "fulfilled") {
        for (const card of searchRes.value.items) {
          const normTitle = card.title.trim().toLowerCase();
          if (seenSubjects.has(card.id) || seenTitles.has(normTitle)) continue;
          seenSubjects.add(card.id);
          seenTitles.add(normTitle);
          merged.push({ word: card.title, subject: card });
          if (merged.length >= limit) break;
        }
      }

      if (merged.length < limit && suggestRes.status === "fulfilled") {
        for (const item of suggestRes.value) {
          const norm = item.word.trim().toLowerCase();
          if (!norm || seenTitles.has(norm)) continue;
          if (item.subject && seenSubjects.has(item.subject.id)) continue;
          seenTitles.add(norm);
          if (item.subject) seenSubjects.add(item.subject.id);
          merged.push(item);
          if (merged.length >= limit) break;
        }
      }

      return NextResponse.json(
        { items: merged },
        {
          headers: {
            "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120",
          },
        }
      );
    }

    const items = await service.getSuggestions(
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
