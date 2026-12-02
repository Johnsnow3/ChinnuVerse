import type { Metadata } from "next";
import { LiveTvCatalogClient } from "@/components/live-tv/LiveTvCatalogClient";
import { sanitizeLiveTvText } from "@/lib/live-tv/security";
import { getLiveTvService, LiveTvUpstreamError } from "@/lib/live-tv/service";
import type { LiveTvApiVersion, LiveTvCataloguePayload } from "@/types/live-tv";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Live TV",
  description:
    "Watch live television channels across sports, movies, news, music, and entertainment natively on ChinnuVerse.",
};

interface LiveTvPageProps {
  searchParams: Promise<{
    version?: string;
    category?: string;
    lang?: string;
    tag?: string;
    q?: string;
  }>;
}

export default async function LiveTvPage({ searchParams }: LiveTvPageProps) {
  const params = await searchParams;
  const version: LiveTvApiVersion = params.version === "v2" ? "v2" : "v1";
  const category = sanitizeLiveTvText(params.category, 64) || "all";
  const lang = sanitizeLiveTvText(params.lang, 48) || "all";
  const tag = sanitizeLiveTvText(params.tag, 48) || "all";
  const query = sanitizeLiveTvText(params.q, 80);

  let initialCatalogue: LiveTvCataloguePayload | null = null;
  let initialError: string | null = null;

  try {
    initialCatalogue = await getLiveTvService().getCatalogue({
      version,
      q: version === "v2" ? query : undefined,
    });
  } catch (err) {
    initialError =
      err instanceof LiveTvUpstreamError
        ? err.message
        : "Unable to load Live TV catalogue right now.";
  }

  return (
    <LiveTvCatalogClient
      initialVersion={version}
      initialCategory={category}
      initialLanguage={lang}
      initialTag={tag}
      initialQuery={query}
      initialCatalogue={initialCatalogue}
      initialError={initialError}
    />
  );
}
