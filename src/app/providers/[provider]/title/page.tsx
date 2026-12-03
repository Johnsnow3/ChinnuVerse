import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ErrorState } from "@/components/ui/StateViews";
import {
  getStreamingEpisodes,
  getStreamingTitleMeta,
} from "@/features/provider-streaming/server/chinnuapis-client";
import {
  getProviderRegistryEntry,
  resolveAllowedProviderId,
} from "@/features/provider-streaming/server/registry";
import { buildProviderHref } from "@/features/provider-streaming/utils/route-builders";
import { StreamingDetailClient } from "@/features/provider-streaming/components/StreamingDetailClient";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: {
  params: Promise<{ provider: string }>;
  searchParams: Promise<{ link?: string }>;
}): Promise<Metadata> {
  const { provider } = await props.params;
  const sp = await props.searchParams;
  const providerId = resolveAllowedProviderId(provider);
  const link = (sp.link ?? "").trim();
  if (!providerId || !link) return { title: "Title Details | ChinnuVerse" };

  const entry = getProviderRegistryEntry(providerId);
  try {
    const meta = await getStreamingTitleMeta({ provider: providerId, link });
    return {
      title: `${meta.title} · ${entry.displayName} | ChinnuVerse`,
      description: meta.synopsis || undefined,
    };
  } catch {
    return { title: `${entry.displayName} Title | ChinnuVerse` };
  }
}

export default async function StreamingTitleDetailPage(props: {
  params: Promise<{ provider: string }>;
  searchParams: Promise<{ link?: string; season?: string }>;
}) {
  const { provider } = await props.params;
  const sp = await props.searchParams;
  const providerId = resolveAllowedProviderId(provider);
  if (!providerId) notFound();

  const registry = getProviderRegistryEntry(providerId);
  const link = (sp.link ?? "").trim();
  if (!link) {
    return (
      <div className="mx-auto max-w-[1400px] px-4 py-12 md:px-8">
        <ErrorState
          title="Missing title identifier"
          description="Select a title from the provider catalogue to open its details."
          secondaryHref={buildProviderHref(providerId)}
          secondaryLabel={`Back to ${registry.displayName}`}
        />
      </div>
    );
  }

  let meta: Awaited<ReturnType<typeof getStreamingTitleMeta>>;
  try {
    meta = await getStreamingTitleMeta({ provider: providerId, link });
  } catch (err) {
    return (
      <div className="mx-auto max-w-[1400px] px-4 py-12 md:px-8">
        <ErrorState
          title={`Unable to load ${registry.displayName} title`}
          description={
            err instanceof Error
              ? err.message
              : "Upstream metadata request failed."
          }
          secondaryHref={buildProviderHref(providerId)}
          secondaryLabel={`Back to ${registry.displayName}`}
        />
      </div>
    );
  }

  const seasonEntries = (meta.linkList || []).filter((e) =>
    Boolean(e.episodesLink)
  );
  const seasonRaw = Number(sp.season ?? "0");
  const initialSeasonIndex =
    Number.isFinite(seasonRaw) && seasonRaw >= 0 && seasonRaw < seasonEntries.length
      ? Math.floor(seasonRaw)
      : 0;

  let initialEpisodes: Awaited<ReturnType<typeof getStreamingEpisodes>> = [];
  let initialEpisodesError: string | null = null;

  const targetSeason = seasonEntries[initialSeasonIndex];
  if (targetSeason?.episodesLink) {
    try {
      initialEpisodes = await getStreamingEpisodes({
        provider: providerId,
        episodesUrl: targetSeason.episodesLink,
      });
    } catch (err) {
      initialEpisodesError =
        err instanceof Error
          ? err.message
          : "Unable to load episodes for this season.";
    }
  }

  return (
    <StreamingDetailClient
      providerId={providerId}
      displayName={registry.displayName}
      metaLink={link}
      meta={meta}
      initialSeasonIndex={initialSeasonIndex}
      initialEpisodes={initialEpisodes}
      initialEpisodesError={initialEpisodesError}
    />
  );
}
