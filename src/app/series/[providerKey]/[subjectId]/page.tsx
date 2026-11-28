import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getMovieProviderService } from "@/lib/providers/service";
import { TitleDetailHero } from "@/components/detail/TitleDetailHero";
import { CastAndCrewStrip } from "@/components/detail/CastAndCrewStrip";
import { SeriesSeasonsPanel } from "@/components/detail/SeriesSeasonsPanel";
import { MovieRail } from "@/components/cinema/MovieRail";
import { ErrorState } from "@/components/ui/StateViews";
import type { MovieCard, ProviderKey } from "@/types/media";

export const dynamic = "force-dynamic";

function parseProvider(raw: string): ProviderKey | null {
  if (raw === "moviebox" || raw === "jsmoviebox") return raw;
  return null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ providerKey: string; subjectId: string }>;
}): Promise<Metadata> {
  const { providerKey, subjectId } = await params;
  const provider = parseProvider(providerKey);
  if (!provider) return { title: "Series Not Found" };

  try {
    const details = await getMovieProviderService().getDetails(subjectId, provider);
    return {
      title: details.year ? `${details.title} (${details.year})` : details.title,
      description:
        details.overview || `Browse seasons and episodes for ${details.title} on ChinnuVerse.`,
      openGraph: {
        title: details.title,
        description: details.overview || undefined,
        images: details.backdropUrl || details.posterUrl ? [details.backdropUrl || details.posterUrl!] : undefined,
      },
    };
  } catch {
    return { title: "Series Details" };
  }
}

export default async function SeriesDetailPage({
  params,
}: {
  params: Promise<{ providerKey: string; subjectId: string }>;
}) {
  const { providerKey, subjectId } = await params;
  const provider = parseProvider(providerKey);
  if (!provider) notFound();

  const service = getMovieProviderService();

  let details;
  try {
    details = await service.getDetails(subjectId, provider);
  } catch {
    return (
      <div className="mx-auto max-w-[1320px] px-4 py-12 md:px-8">
        <ErrorState
          title="Series details unavailable"
          description="This series could not be found or upstream catalog providers are currently unavailable."
          secondaryHref="/discover?type=series"
          secondaryLabel="Browse Series"
        />
      </div>
    );
  }

  if (details.mediaType === "movie") {
    redirect(`/movie/${encodeURIComponent(details.provider)}/${encodeURIComponent(details.subjectId)}`);
  }

  const firstSeason = details.seasons[0];
  const defaultSeason = firstSeason?.seasonNumber ?? 1;
  const defaultEpisode = firstSeason?.availableEpisodes[0] ?? 1;

  let recommendations: MovieCard[] = [];
  try {
    const recs = await service.getRecommendations(subjectId, details.provider, 1, 18);
    recommendations = recs.filter((item) => item.subjectId !== details.subjectId);
  } catch {
    recommendations = [];
  }

  return (
    <div className="mx-auto max-w-[1320px] space-y-10 px-4 py-6 md:space-y-12 md:px-8 md:py-10">
      <TitleDetailHero
        details={details}
        defaultSeason={defaultSeason}
        defaultEpisode={defaultEpisode}
        playable={details.hasResource && details.seasons.some((s) => s.availableEpisodes.length > 0)}
      />

      <SeriesSeasonsPanel
        provider={details.provider}
        subjectId={details.subjectId}
        detailPath={details.detailPath}
        seasons={details.seasons}
        initialSeason={defaultSeason}
        seriesItem={details}
      />

      <CastAndCrewStrip cast={details.cast} />

      {recommendations.length > 0 && (
        <MovieRail
          title="More Like This"
          subtitle="Recommended series and titles"
          items={recommendations}
        />
      )}
    </div>
  );
}
