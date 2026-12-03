import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getStreamingProviderPosts } from "@/features/provider-streaming/server/chinnuapis-client";
import {
  getProviderRegistryEntry,
  resolveAllowedProviderId,
} from "@/features/provider-streaming/server/registry";
import { StreamingBrowseGridClient } from "@/features/provider-streaming/components/StreamingBrowseGridClient";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: {
  params: Promise<{ provider: string }>;
  searchParams: Promise<{ filter?: string }>;
}): Promise<Metadata> {
  const { provider } = await props.params;
  const sp = await props.searchParams;
  const providerId = resolveAllowedProviderId(provider);
  if (!providerId) return { title: "Browse | ChinnuVerse" };
  const entry = getProviderRegistryEntry(providerId);
  return {
    title: `${sp.filter || entry.displayName} · ${entry.displayName} | ChinnuVerse`,
  };
}

export default async function StreamingBrowsePage(props: {
  params: Promise<{ provider: string }>;
  searchParams: Promise<{ filter?: string }>;
}) {
  const { provider } = await props.params;
  const sp = await props.searchParams;
  const providerId = resolveAllowedProviderId(provider);
  if (!providerId) notFound();

  const registry = getProviderRegistryEntry(providerId);
  const filter = (sp.filter ?? "").trim();

  let initialItems: Awaited<ReturnType<typeof getStreamingProviderPosts>> = [];
  let initialError: string | null = null;

  try {
    initialItems = await getStreamingProviderPosts({
      provider: providerId,
      filter,
      page: 1,
    });
  } catch (err) {
    initialError =
      err instanceof Error
        ? err.message
        : `Unable to load ${filter || registry.displayName} titles.`;
  }

  return (
    <StreamingBrowseGridClient
      providerId={providerId}
      displayName={registry.displayName}
      filter={filter}
      cardAspect={registry.cardAspect}
      initialItems={initialItems}
      initialError={initialError}
    />
  );
}
