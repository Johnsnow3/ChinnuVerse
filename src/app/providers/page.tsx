import React from "react";
import type { Metadata } from "next";
import {
  getStreamingProviderCatalog,
  getStreamingProviderInfo,
  getStreamingProviderPosts,
  getStreamingProviderStatus,
} from "@/features/provider-streaming/server/chinnuapis-client";
import { listRegisteredProviders } from "@/features/provider-streaming/server/registry";
import {
  StreamingProviderHubClient,
  type StreamingProviderSectionData,
  type StreamingShelfWithPosts,
} from "@/features/provider-streaming/components/StreamingProviderHubClient";
import type { ProviderDirectoryItem } from "@/features/provider-streaming/types";

export const dynamic = "force-dynamic";

const INITIAL_SSR_SHELF_LIMIT = 2;

export const metadata: Metadata = {
  title: "Streaming Partners · Netflix, Disney+, Prime Video | ChinnuVerse",
  description:
    "Browse Netflix, Disney+, and Prime Video catalogues with a dedicated isolated player on ChinnuVerse.",
};

export default async function StreamingProvidersHubPage() {
  const registered = listRegisteredProviders();
  const initialProvider = registered[0]!;

  // Only block SSR on lightweight directory checks + top 2 shelves of the active default tab;
  // additional shelves & secondary provider tabs load progressively on the client.
  const [directory, initialSection] = await Promise.all([
    Promise.all(
      registered.map(async (entry): Promise<ProviderDirectoryItem> => {
        const [infoRes, statusRes] = await Promise.allSettled([
          getStreamingProviderInfo(entry.providerId),
          getStreamingProviderStatus(entry.providerId),
        ]);
        return {
          providerId: entry.providerId,
          displayName: entry.displayName,
          tagline: entry.tagline,
          cardAspect: entry.cardAspect,
          brandAccentHex: entry.brandAccentHex,
          brandTintClass: entry.brandTintClass,
          apiInfo: infoRes.status === "fulfilled" ? infoRes.value : null,
          status: statusRes.status === "fulfilled" ? statusRes.value : null,
          error:
            infoRes.status === "rejected"
              ? infoRes.reason instanceof Error
                ? infoRes.reason.message
                : "Unavailable"
              : undefined,
        };
      })
    ),
    (async (): Promise<StreamingProviderSectionData> => {
      try {
        const catalog = await getStreamingProviderCatalog(
          initialProvider.providerId
        );
        const eagerCatalog = catalog.slice(0, INITIAL_SSR_SHELF_LIMIT);
        const deferredCatalog = catalog.slice(INITIAL_SSR_SHELF_LIMIT);

        const eagerShelves: StreamingShelfWithPosts[] = await Promise.all(
          eagerCatalog.map(async (shelf) => {
            try {
              const items = await getStreamingProviderPosts({
                provider: initialProvider.providerId,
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

        const deferredShelves: StreamingShelfWithPosts[] = deferredCatalog.map(
          (shelf) => ({
            shelf,
            items: [],
            deferred: true,
          })
        );

        return {
          providerId: initialProvider.providerId,
          shelves: [...eagerShelves, ...deferredShelves],
        };
      } catch (err) {
        return {
          providerId: initialProvider.providerId,
          shelves: [],
          error:
            err instanceof Error
              ? err.message
              : `Unable to load ${initialProvider.displayName} catalogue.`,
        };
      }
    })(),
  ]);

  return (
    <StreamingProviderHubClient
      directory={directory}
      initialSections={[initialSection]}
    />
  );
}
