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
import { buildShareMetadata } from "@/lib/seo/metadata";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: {
  params: Promise<{ provider: string }>;
}): Promise<Metadata> {
  const { provider } = await props.params;
  const providerId = resolveAllowedProviderId(provider);
  if (!providerId) return { title: "Provider Not Found" };
  const entry = getProviderRegistryEntry(providerId);
  return buildShareMetadata({
    title: `${entry.displayName} — OTT`,
    description: `Browse ${entry.displayName} catalogue and watch on ChinnuVerse.`,
    canonicalPath: `/providers/${encodeURIComponent(entry.providerId)}`,
    ogType: "website",
    badge: entry.displayName,
    imageType: "ott",
  });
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
    deferred?: boolean;
  }> = [];

  if (catRes.status === "fulfilled") {
    const INITIAL_SSR_SHELF_LIMIT = 2;
    const eagerCatalog = catRes.value.slice(0, INITIAL_SSR_SHELF_LIMIT);
    const deferredCatalog = catRes.value.slice(INITIAL_SSR_SHELF_LIMIT);

    const eagerShelves = await Promise.all(
      eagerCatalog.map(async (shelf) => {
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

    const deferredShelves = deferredCatalog.map((shelf) => ({
      shelf,
      items: [],
      deferred: true,
    }));

    initialShelves = [...eagerShelves, ...deferredShelves];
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
