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

export const metadata: Metadata = {
  title: "Streaming Partners · Netflix, Disney+, Prime Video | ChinnuVerse",
  description:
    "Browse Netflix, Disney+, and Prime Video catalogues with a dedicated isolated player on ChinnuVerse.",
};

export default async function StreamingProvidersHubPage() {
  const registered = listRegisteredProviders();

  const [directory, sections] = await Promise.all([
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
    Promise.all(
      registered.map(async (entry): Promise<StreamingProviderSectionData> => {
        try {
          const catalog = await getStreamingProviderCatalog(entry.providerId);
          const shelves: StreamingShelfWithPosts[] = await Promise.all(
            catalog.map(async (shelf) => {
              try {
                const items = await getStreamingProviderPosts({
                  provider: entry.providerId,
                  filter: shelf.filter,
                  page: 1,
                });
                return { shelf, items };
              } catch (err) {
                return {
                  shelf,
                  items: [],
                  error:
                    err instanceof Error
                      ? err.message
                      : "Unable to load shelf.",
                };
              }
            })
          );
          return { providerId: entry.providerId, shelves };
        } catch (err) {
          return {
            providerId: entry.providerId,
            shelves: [],
            error:
              err instanceof Error
                ? err.message
                : `Unable to load ${entry.displayName} catalogue.`,
          };
        }
      })
    ),
  ]);

  return (
    <StreamingProviderHubClient
      directory={directory}
      initialSections={sections}
    />
  );
}
