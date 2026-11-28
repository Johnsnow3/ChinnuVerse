import React from "react";
import Link from "next/link";
import { Compass, Globe } from "lucide-react";

export function GenreExploreStrip({
  genres,
  countries,
}: {
  genres: string[];
  countries: string[];
}) {
  if (genres.length === 0 && countries.length === 0) return null;

  return (
    <section
      aria-label="Browse by genre and region"
      className="grid gap-6 rounded-2xl border border-border bg-charcoal/70 p-6 md:grid-cols-2 md:p-8"
    >
      {genres.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-warm-white">
            <Compass className="h-4 w-4 text-cinema-red" />
            Explore by Genre
          </div>
          <div className="flex flex-wrap gap-2">
            {genres.slice(0, 14).map((genre) => (
              <Link
                key={genre}
                href={`/discover?genre=${encodeURIComponent(genre)}`}
                className="rounded-full border border-border bg-midnight px-3.5 py-1.5 text-xs font-medium text-muted transition-colors hover:border-cinema-red/60 hover:text-warm-white"
              >
                {genre}
              </Link>
            ))}
          </div>
        </div>
      )}

      {countries.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-warm-white">
            <Globe className="h-4 w-4 text-gold" />
            Explore by Country & Region
          </div>
          <div className="flex flex-wrap gap-2">
            {countries.slice(0, 12).map((country) => (
              <Link
                key={country}
                href={`/discover?country=${encodeURIComponent(country)}`}
                className="rounded-full border border-border bg-midnight px-3.5 py-1.5 text-xs font-medium text-muted transition-colors hover:border-gold/50 hover:text-warm-white"
              >
                {country}
              </Link>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
