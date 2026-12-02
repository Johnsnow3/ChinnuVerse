import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LiveTvWatchShell } from "@/components/live-tv/LiveTvWatchShell";
import {
  buildLiveTvCatalogQuery,
  isValidLiveTvChannelId,
  sanitizeLiveTvText,
} from "@/lib/live-tv/security";
import { getLiveTvService } from "@/lib/live-tv/service";
import type {
  LiveTvApiVersion,
  LiveTvChannel,
  LiveTvGuidePayload,
} from "@/types/live-tv";

export const dynamic = "force-dynamic";

interface LiveTvChannelPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    version?: string;
    category?: string;
    lang?: string;
    tag?: string;
    q?: string;
  }>;
}

export async function generateMetadata({
  params,
  searchParams,
}: LiveTvChannelPageProps): Promise<Metadata> {
  const { id: rawId } = await params;
  const sp = await searchParams;
  const decodedId = decodeURIComponent(rawId || "").trim();
  if (!isValidLiveTvChannelId(decodedId)) {
    return { title: "Live TV Channel" };
  }

  const version: LiveTvApiVersion = sp.version === "v2" ? "v2" : "v1";
  try {
    const cat = await getLiveTvService().getCatalogue({ version });
    const match = cat.channels.find((c) => c.id === decodedId);
    if (match) {
      return { title: `${match.name} • Live TV` };
    }
  } catch {
    // Fallback cleanly to channel ID title
  }

  return {
    title: `${decodedId} • Live TV`,
  };
}

export default async function LiveTvChannelPage({
  params,
  searchParams,
}: LiveTvChannelPageProps) {
  const { id: rawId } = await params;
  let channelId = "";
  try {
    channelId = decodeURIComponent(rawId).trim();
  } catch {
    notFound();
  }

  if (!isValidLiveTvChannelId(channelId)) {
    notFound();
  }

  const sp = await searchParams;
  const version: LiveTvApiVersion = sp.version === "v2" ? "v2" : "v1";
  const category = sanitizeLiveTvText(sp.category, 64);
  const lang = sanitizeLiveTvText(sp.lang, 48);
  const tag = sanitizeLiveTvText(sp.tag, 48);
  const q = sanitizeLiveTvText(sp.q, 80);

  const filterQuery = buildLiveTvCatalogQuery({
    version,
    category,
    lang,
    tag,
    q,
  });
  const backHref = `/live-tv${filterQuery}`;

  const service = getLiveTvService();
  let channel: LiveTvChannel = {
    id: channelId,
    name: channelId,
    category: "Live TV",
    language: "",
    tags: [],
    version,
    hasLiveIndicator: true,
  };
  let relatedChannels: LiveTvChannel[] = [];
  let initialGuide: LiveTvGuidePayload | null = null;

  const [catalogueResult, guideResult] = await Promise.allSettled([
    service.getCatalogue({ version }),
    version === "v1" ? service.getGuide(channelId) : Promise.resolve(null),
  ]);

  if (catalogueResult.status === "fulfilled") {
    const all = catalogueResult.value.channels;
    const match = all.find((c) => c.id === channelId);
    if (match) {
      channel = match;
      relatedChannels = all
        .filter(
          (c) =>
            c.id !== channelId &&
            c.category.toLowerCase() === match.category.toLowerCase()
        )
        .slice(0, 12);
    } else {
      relatedChannels = all.filter((c) => c.id !== channelId).slice(0, 12);
    }
  }

  if (guideResult.status === "fulfilled" && guideResult.value) {
    initialGuide = guideResult.value;
  }

  return (
    <LiveTvWatchShell
      channel={channel}
      version={version}
      backHref={backHref}
      relatedHrefSuffix={filterQuery}
      initialGuide={initialGuide}
      relatedChannels={relatedChannels}
    />
  );
}
