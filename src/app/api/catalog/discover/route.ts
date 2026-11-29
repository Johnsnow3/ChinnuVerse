import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getMovieProviderService } from "@/lib/providers/service";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { deduplicateCards } from "@/lib/providers/normalizer";
import type { MovieCard } from "@/types/media";

const querySchema = z.object({
  view: z.enum(["all", "trending"]).default("all"),
  type: z.enum(["all", "movie", "series"]).default("all"),
  genre: z.string().trim().max(60).optional().default(""),
  country: z.string().trim().max(60).optional().default(""),
  section: z.string().trim().max(80).optional().default(""),
  sort: z.enum(["featured", "rating", "newest", "title"]).default("featured"),
  page: z.coerce.number().int().min(0).max(20).default(0),
});

function applyFiltersAndSort(
  items: MovieCard[],
  opts: z.infer<typeof querySchema>
): MovieCard[] {
  let out = items;

  if (opts.type !== "all") {
    out = out.filter((item) => item.mediaType === opts.type);
  }
  if (opts.genre) {
    const gLower = opts.genre.toLowerCase();
    out = out.filter((item) =>
      item.genres.some((g) => g.toLowerCase() === gLower)
    );
  }
  if (opts.country) {
    const cLower = opts.country.toLowerCase();
    out = out.filter((item) => item.country?.toLowerCase() === cLower);
  }

  if (opts.sort === "rating") {
    out = [...out].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
  } else if (opts.sort === "newest") {
    out = [...out].sort((a, b) => {
      const da = a.releaseDate || String(a.year ?? 0);
      const db = b.releaseDate || String(b.year ?? 0);
      return db.localeCompare(da);
    });
  } else if (opts.sort === "title") {
    out = [...out].sort((a, b) => a.title.localeCompare(b.title));
  }

  return out;
}

export async function GET(request: NextRequest) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`discover:${ip}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many catalog requests. Please slow down." },
      { status: 429 }
    );
  }

  const parsed = querySchema.safeParse({
    view: request.nextUrl.searchParams.get("view") ?? "all",
    type: request.nextUrl.searchParams.get("type") ?? "all",
    genre: request.nextUrl.searchParams.get("genre") ?? "",
    country: request.nextUrl.searchParams.get("country") ?? "",
    section: request.nextUrl.searchParams.get("section") ?? "",
    sort: request.nextUrl.searchParams.get("sort") ?? "featured",
    page: request.nextUrl.searchParams.get("page") ?? 0,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid discover filter parameters." },
      { status: 400 }
    );
  }

  const opts = parsed.data;
  const service = getMovieProviderService();

  try {
    let pool: MovieCard[] = [];
    let sectionTitles: string[] = [];
    let customHasMore: boolean | undefined;
    const isIndianSection = opts.section.toLowerCase() === "indian movies";
    const isIndiaCountry = opts.country.toLowerCase() === "india";

    if (isIndianSection || (isIndiaCountry && opts.page > 0)) {
      const indian = await service.getLatestIndianMovies(opts.page + 1, 24);
      pool = indian.items;
      customHasMore = indian.hasMore;
    } else if (opts.view === "trending" || opts.page > 0) {
      const tr = await service.getTrending(opts.page, 24);
      pool = tr.items;
    } else {
      const [homepage, trending, indian] = await Promise.all([
        service.getHomepage(),
        service.getTrending(0, 24),
        service.getLatestIndianMovies(1, 24),
      ]);
      sectionTitles = [
        "Indian Movies",
        ...homepage.sections
          .map((s) => s.title)
          .filter((t) => t.toLowerCase() !== "indian movies"),
      ];

      if (opts.section) {
        const matched = homepage.sections.find(
          (s) => s.title.toLowerCase() === opts.section.toLowerCase()
        );
        pool = matched ? matched.items : [];
      } else {
        pool = deduplicateCards([
          ...trending.items,
          ...indian.items,
          ...homepage.sections.flatMap((s) => s.items),
        ]);
      }
    }

    const availableGenres = Array.from(
      new Set(pool.flatMap((item) => item.genres))
    )
      .filter((g) => g.toLowerCase() !== "adult" && g.toLowerCase() !== "erotic")
      .sort((a, b) => a.localeCompare(b));

    const availableCountries = Array.from(
      new Set(
        pool
          .map((item) => item.country)
          .filter((c): c is string => Boolean(c))
      )
    ).sort((a, b) => a.localeCompare(b));

    const filtered = applyFiltersAndSort(pool, opts);

    return NextResponse.json(
      {
        items: filtered,
        page: opts.page,
        hasMore:
          customHasMore !== undefined
            ? customHasMore
            : opts.view === "trending"
            ? pool.length >= 18
            : opts.page === 0,
        availableGenres,
        availableCountries,
        sections: sectionTitles,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=90, stale-while-revalidate=180",
        },
      }
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to load catalog items right now." },
      { status: 502 }
    );
  }
}
