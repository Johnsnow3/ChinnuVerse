import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  getStreamingProviderCatalog,
  getStreamingProviderInfo,
  getStreamingProviderPosts,
  getStreamingProviderStatus,
} from "@/features/provider-streaming/server/chinnuapis-client";
import {
  getProviderRegistryEntry,
  listRegisteredProviders,
  resolveAllowedProviderId,
} from "@/features/provider-streaming/server/registry";
import { StreamingProviderPageClient } from "@/features/provider-streaming/components/StreamingProviderPageClient";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: {
  params: Promise<{ provider: string }>;
}): Promise<Metadata> {
  const { provider } = await props.params;
  const providerId = resolveAllowedProviderId(provider);
  if (!providerId) return { title: "Provider Not Found | ChinnuVerse" };
  const entry = getProviderRegistryEntry(providerId);
  return {
    title: `${entry.displayName} (${providerId}) | ChinnuVerse`,
    description: `Browse ${entry.displayName} catalogue and watch on ChinnuVerse.`,
  };
}

export default async function StreamingProviderPage(props: {
  params: Promise<{ provider: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const { provider } = await props.params;
  const sp = await props.searchParams;
  const providerId = resolveAllowedProviderId(provider);
  if (!providerId) notFound();

  const registry = getProviderRegistryEntry(providerId);
  const allProviders = listRegisteredProviders().map((p) => ({
    providerId: p.providerId,
    displayName: p.displayName,
  }));

  const [infoRes, statusRes, catRes] = await Promise.allSettled([
    getStreamingProviderInfo(providerId),
    getStreamingProviderStatus(providerId),
    getStreamingProviderCatalog(providerId),
  ]);

  const providerInfo = infoRes.status === "fulfilled" ? infoRes.value : null;
  const providerStatus = statusRes.status === "fulfilled" ? statusRes.value : null;

  let initialError: string | null = null;
  let initialShelves: Array<{
    shelf: { title: string; filter: string };
    items: Awaited<ReturnType<typeof getStreamingProviderPosts>>;
    error?: string | null;
  }> = [];

  if (catRes.status === "fulfilled") {
    initialShelves = await Promise.all(
      catRes.value.map(async (shelf) => {
        try {
          const items = await getStreamingProviderPosts({
            provider: providerId,
            filter: shelf.filter,
            page: 1,
          });
          return { shelf, items };
        } catch (err) {
          return {
            shelf,
            items: [],
            error:
              err instanceof Error ? err.message : "Unable to load shelf.",
          };
        }
      })
    );
  } else {
    initialError =
      catRes.reason instanceof Error
        ? catRes.reason.message
        : `Unable to load ${registry.displayName} catalog right now.`;
  }

  return (
    <StreamingProviderPageClient
      providerId={providerId}
      displayName={registry.displayName}
      tagline={registry.tagline}
      cardAspect={registry.cardAspect}
      allProviders={allProviders}
      providerInfo={providerInfo}
      providerStatus={providerStatus}
      initialShelves={initialShelves}
      initialError={initialError}
      initialQuery={sp.q ?? ""}
    />
  );
}
