import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getMovieProviderService } from "@/lib/providers/service";
import { buildShareMetadata } from "@/lib/seo/metadata";
import { TitleDetailHero } from "@/components/detail/TitleDetailHero";
import { CastAndCrewStrip } from "@/components/detail/CastAndCrewStrip";
import { MovieMediaAvailability } from "@/components/detail/MovieMediaAvailability";
import { MovieRail } from "@/components/cinema/MovieRail";
import { ErrorState } from "@/components/ui/StateViews";
import type { MediaResolutionBundle, ProviderKey } from "@/types/media";

export const dynamic = "force-dynamic";

function parseProvider(raw: string): ProviderKey | null {
  // Keep legacy /movie/moviebox/:id URLs valid while routing strictly through JSMovieBox
  if (raw === "jsmoviebox" || raw === "moviebox") return "jsmoviebox";
  return null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ providerKey: string; subjectId: string }>;
}): Promise<Metadata> {
  const { providerKey, subjectId } = await params;
  const provider = parseProvider(providerKey);
  if (!provider) return { title: "Title Not Found" };

  try {
    const details = await getMovieProviderService().getDetails(subjectId);
    const formattedTitle = details.year
      ? `${details.title} (${details.year})`
      : details.title;
    return buildShareMetadata({
      title: formattedTitle,
      description:
        details.overview || `Watch and explore ${details.title} on ChinnuVerse.`,
      canonicalPath: `/movie/jsmoviebox/${encodeURIComponent(details.subjectId)}`,
      ogType: "video.movie",
      badge: "Movie",
      year: details.year,
      rating: details.rating,
      artworkUrl: details.posterUrl || details.backdropUrl,
      imageType: "movie",
    });
  } catch {
    return buildShareMetadata({
      title: "Movie Details",
      description: "Explore movies and streaming details on ChinnuVerse.",
      canonicalPath: `/movie/jsmoviebox/${encodeURIComponent(subjectId)}`,
      ogType: "video.movie",
      imageType: "movie",
    });
  }
}

export default async function MovieDetailPage({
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
    details = await service.getDetails(subjectId);
  } catch {
    return (
      <div className="mx-auto max-w-[1400px] px-4 py-12 md:px-8">
        <ErrorState
          title="Movie details unavailable"
          description="This title could not be found or the catalog provider is currently unavailable."
          secondaryHref="/"
          secondaryLabel="Back to Home"
        />
      </div>
    );
  }

  if (details.mediaType === "series") {
    redirect(`/series/jsmoviebox/${encodeURIComponent(details.subjectId)}`);
  }

  const [recsRes, mediaRes] = await Promise.allSettled([
    service.getRecommendations(subjectId, "jsmoviebox", 1, 18),
    details.hasResource && details.detailPath
      ? service.getMediaBundle({
          subjectId: details.subjectId,
          detailPath: details.detailPath,
          season: 0,
          episode: 0,
          allowFallback: false,
        })
      : Promise.resolve(null),
  ]);

  const recommendations =
    recsRes.status === "fulfilled"
      ? recsRes.value.filter((item) => item.subjectId !== details.subjectId)
      : [];

  const mediaBundle: MediaResolutionBundle | null =
    mediaRes.status === "fulfilled" ? mediaRes.value : null;

  const playable = mediaBundle ? mediaBundle.streams.length > 0 : details.hasResource;

  return (
    <div className="mx-auto max-w-[1400px] space-y-10 px-4 py-6 md:space-y-12 md:px-8 md:py-10">
      <TitleDetailHero
        details={details}
        playable={playable}
        downloads={mediaBundle?.downloads}
        downloadProvider={mediaBundle?.provider}
      />

      <MovieMediaAvailability item={details} bundle={mediaBundle} />

      <CastAndCrewStrip cast={details.cast} />

      {recommendations.length > 0 && (
        <MovieRail
          title="More Like This"
          subtitle="Recommended movies and titles"
          items={recommendations}
          seeAllHref="/discover?type=movie"
        />
      )}
    </div>
  );
}
