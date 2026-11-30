import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getMovieProviderService } from "@/lib/providers/service";
import { getServerAuthContext } from "@/lib/supabase/server";
import { CinemaPlayerShell } from "@/components/player/CinemaPlayerShell";
import { ErrorState } from "@/components/ui/StateViews";
import type { MediaResolutionBundle, ProviderKey } from "@/types/media";

export const dynamic = "force-dynamic";

function parseProvider(raw: string): ProviderKey | null {
  if (raw === "moviebox" || raw === "jsmoviebox") return raw;
  return null;
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ providerKey: string; subjectId: string }>;
  searchParams: Promise<{ season?: string; episode?: string }>;
}): Promise<Metadata> {
  const { providerKey, subjectId } = await params;
  const sp = await searchParams;
  const provider = parseProvider(providerKey);
  if (!provider) return { title: "Player" };

  try {
    const details = await getMovieProviderService().getDetails(subjectId, provider);
    const suffix =
      details.mediaType === "series"
        ? ` · S${sp.season || 1} E${sp.episode || 1}`
        : "";
    return {
      title: `Watch ${details.title}${suffix}`,
      description: `Stream ${details.title} on ChinnuVerse.`,
    };
  } catch {
    return { title: "Watch" };
  }
}

export default async function WatchPage({
  params,
  searchParams,
}: {
  params: Promise<{ providerKey: string; subjectId: string }>;
  searchParams: Promise<{
    detailPath?: string;
    season?: string;
    episode?: string;
    quality?: string;
  }>;
}) {
  const { providerKey, subjectId } = await params;
  const sp = await searchParams;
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
          title="Unable to load player title"
          description="Could not fetch metadata for this movie or series. Please return to discovery or try again."
          secondaryHref="/discover"
          secondaryLabel="Browse Catalog"
        />
      </div>
    );
  }

  const isSeries = details.mediaType === "series";
  const detailPath = (sp.detailPath || details.detailPath || "").trim();

  // Resolve valid season & episode for series (honoring sparse availableEpisodes!)
  let season = 0;
  let episode = 0;
  if (isSeries && details.seasons.length > 0) {
    const reqSeason = Number.parseInt(sp.season || "0", 10);
    const matchedSeason =
      details.seasons.find((s) => s.seasonNumber === reqSeason) ??
      details.seasons[0]!;
    season = matchedSeason.seasonNumber;

    const reqEp = Number.parseInt(sp.episode || "0", 10);
    if (matchedSeason.availableEpisodes.includes(reqEp)) {
      episode = reqEp;
    } else {
      episode = matchedSeason.availableEpisodes[0] ?? Math.max(1, reqEp);
    }
  } else if (isSeries) {
    season = Math.max(1, Number.parseInt(sp.season || "1", 10) || 1);
    episode = Math.max(1, Number.parseInt(sp.episode || "1", 10) || 1);
  }

  let initialBundle: (MediaResolutionBundle & { fallbackUsed?: boolean }) | null =
    null;
  let initialResolveError: string | null = null;

  if (detailPath && !details.isForbidden) {
    try {
      initialBundle = await service.getMediaBundle({
        subjectId: details.subjectId,
        detailPath,
        season,
        episode,
        allowFallback: false,
      });
    } catch {
      initialResolveError =
        "The primary media provider could not resolve streams right now.";
    }
  } else if (!detailPath) {
    initialResolveError = "Missing detail path identifier for media resolution.";
  }

  const qualityParam = sp.quality ? Number.parseInt(sp.quality, 10) : null;
  let isAdminUser = false;
  try {
    const authCtx = await getServerAuthContext();
    isAdminUser = Boolean(authCtx.isAdmin);
  } catch {
    isAdminUser = false;
  }

  return (
    <CinemaPlayerShell
      details={details}
      initialBundle={initialBundle}
      initialFallbackUsed={Boolean(initialBundle?.fallbackUsed)}
      season={season}
      episode={episode}
      initialQualityParam={
        qualityParam && Number.isFinite(qualityParam) ? qualityParam : null
      }
      initialResolveError={initialResolveError}
      canViewDiagnostics={process.env.NODE_ENV !== "production" || isAdminUser}
    />
  );
}
