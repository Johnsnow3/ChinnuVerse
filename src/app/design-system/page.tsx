import fs from "node:fs";
import path from "node:path";
import { DesignSystemShowcase } from "@/components/design/DesignSystemShowcase";
import type { MovieCard } from "@/types/media";

interface RawFixtureItem {
  subjectId: string;
  subjectType: number;
  title: string;
  description?: string;
  releaseDate?: string;
  duration?: number;
  genre?: string;
  cover?: { url?: string };
  stills?: { url?: string };
  countryName?: string;
  imdbRatingValue?: string;
  imdbRatingCount?: number;
  hasResource?: boolean;
  detailPath?: string;
  isPornographic?: boolean;
}

function loadSanitizedFixtureCards(): MovieCard[] {
  const files = [
    "primary-item-details-movie.json",
    "primary-search-movies.json",
    "primary-search-series.json",
    "primary-recommendations.json",
  ];
  const seen = new Set<string>();
  const cards: MovieCard[] = [];

  for (const file of files) {
    const full = path.join(process.cwd(), "fixtures", "api", file);
    if (!fs.existsSync(full)) continue;
    const raw = JSON.parse(fs.readFileSync(full, "utf8"));
    const items: RawFixtureItem[] = raw?.data?.subject
      ? [raw.data.subject]
      : raw?.data?.items ?? [];

    for (const item of items) {
      if (!item?.subjectId || seen.has(item.subjectId)) continue;
      if (item.isPornographic || (item.genre && item.genre.includes("Adult"))) continue;
      seen.add(item.subjectId);
      const year = item.releaseDate
        ? Number.parseInt(item.releaseDate.slice(0, 4), 10)
        : undefined;
      const rating = item.imdbRatingValue
        ? Number.parseFloat(item.imdbRatingValue)
        : undefined;

      cards.push({
        id: `moviebox:${item.subjectId}`,
        provider: "moviebox",
        providerId: item.subjectId,
        subjectId: item.subjectId,
        detailPath: item.detailPath,
        title: item.title,
        posterUrl: item.cover?.url,
        backdropUrl: item.stills?.url,
        year: Number.isFinite(year) ? year : undefined,
        releaseDate: item.releaseDate || undefined,
        rating: Number.isFinite(rating) ? rating : undefined,
        ratingCount: item.imdbRatingCount,
        durationSeconds: item.duration,
        genres: item.genre
          ? item.genre
              .split(",")
              .map((g) => g.trim())
              .filter(Boolean)
          : [],
        country: item.countryName || undefined,
        mediaType: item.subjectType === 2 ? "series" : "movie",
        overview: item.description || undefined,
        hasResource: Boolean(item.hasResource),
      });
    }
  }

  return cards.slice(0, 10);
}

export default function DesignSystemPage() {
  const fixtureItems = loadSanitizedFixtureCards();
  return <DesignSystemShowcase fixtureItems={fixtureItems} />;
}
