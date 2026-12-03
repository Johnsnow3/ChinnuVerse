import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ErrorState } from "@/components/ui/StateViews";
import {
  getProviderRegistryEntry,
  resolveAllowedProviderId,
} from "@/features/provider-streaming/server/registry";
import { buildProviderHref } from "@/features/provider-streaming/utils/route-builders";
import { ProviderPlayerShell } from "@/features/provider-streaming/components/player/ProviderPlayerShell";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: {
  params: Promise<{ provider: string }>;
  searchParams: Promise<{ title?: string; epLabel?: string }>;
}): Promise<Metadata> {
  const { provider } = await props.params;
  const sp = await props.searchParams;
  const providerId = resolveAllowedProviderId(provider);
  if (!providerId) return { title: "Player | ChinnuVerse" };
  const entry = getProviderRegistryEntry(providerId);
  const titlePart = sp.title || entry.displayName;
  const subPart = sp.epLabel ? ` · ${sp.epLabel}` : "";
  return {
    title: `${titlePart}${subPart} · Watch | ChinnuVerse`,
  };
}

export default async function StreamingProviderWatchPage(props: {
  params: Promise<{ provider: string }>;
  searchParams: Promise<{
    link?: string;
    titleLink?: string;
    type?: string;
    title?: string;
    epLabel?: string;
    season?: string;
    episode?: string;
    image?: string;
    server?: string;
  }>;
}) {
  const { provider } = await props.params;
  const sp = await props.searchParams;
  const providerId = resolveAllowedProviderId(provider);
  if (!providerId) notFound();

  const registry = getProviderRegistryEntry(providerId);
  const streamLink = (sp.link ?? "").trim();

  if (!streamLink) {
    return (
      <div className="mx-auto max-w-[1400px] px-4 py-12 md:px-8">
        <ErrorState
          title="Missing stream identifier"
          description="Choose a title or episode to launch playback."
          secondaryHref={buildProviderHref(providerId)}
          secondaryLabel={`Back to ${registry.displayName}`}
        />
      </div>
    );
  }

  const seasonIndex =
    sp.season !== undefined && Number.isFinite(Number(sp.season))
      ? Number(sp.season)
      : undefined;
  const episodeIndex =
    sp.episode !== undefined && Number.isFinite(Number(sp.episode))
      ? Number(sp.episode)
      : undefined;

  return (
    <ProviderPlayerShell
      providerId={providerId}
      displayName={registry.displayName}
      streamLink={streamLink}
      titleLink={(sp.titleLink ?? streamLink).trim()}
      mediaType={(sp.type ?? "movie").trim() || "movie"}
      title={(sp.title ?? registry.displayName).trim()}
      episodeLabel={sp.epLabel?.trim() || undefined}
      seasonIndex={seasonIndex}
      episodeIndex={episodeIndex}
      image={sp.image?.trim() || undefined}
      preferredServerName={sp.server?.trim() || undefined}
    />
  );
}
