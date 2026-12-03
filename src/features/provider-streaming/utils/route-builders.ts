import type { StreamingProviderId } from "../types";

export function buildProviderHubHref(): string {
  return "/providers";
}

export function buildProviderHref(providerId: StreamingProviderId): string {
  return `/providers/${encodeURIComponent(providerId)}`;
}

export function buildProviderBrowseHref(
  providerId: StreamingProviderId,
  filter: string
): string {
  const params = new URLSearchParams();
  params.set("filter", filter);
  return `/providers/${encodeURIComponent(providerId)}/browse?${params.toString()}`;
}

export function buildProviderSearchHref(
  providerId: StreamingProviderId,
  query?: string
): string {
  const base = buildProviderHref(providerId);
  const q = query?.trim();
  if (!q) return `${base}#provider-search`;
  const params = new URLSearchParams();
  params.set("q", q);
  return `${base}?${params.toString()}#provider-search`;
}

export function buildProviderTitleHref(
  providerId: StreamingProviderId,
  link: string
): string {
  const params = new URLSearchParams();
  params.set("link", link);
  return `/providers/${encodeURIComponent(providerId)}/title?${params.toString()}`;
}

export function buildProviderWatchHref(params: {
  providerId: StreamingProviderId;
  link: string;
  titleLink?: string;
  type?: string;
  title?: string;
  episodeLabel?: string;
  seasonIndex?: number;
  episodeIndex?: number;
  image?: string;
}): string {
  const sp = new URLSearchParams();
  sp.set("link", params.link);
  if (params.titleLink) sp.set("titleLink", params.titleLink);
  if (params.type) sp.set("type", params.type);
  if (params.title) sp.set("title", params.title);
  if (params.episodeLabel) sp.set("epLabel", params.episodeLabel);
  if (params.seasonIndex !== undefined) sp.set("season", String(params.seasonIndex));
  if (params.episodeIndex !== undefined) sp.set("episode", String(params.episodeIndex));
  if (params.image) sp.set("image", params.image);
  return `/providers/${encodeURIComponent(params.providerId)}/watch?${sp.toString()}`;
}

export function formatPlayerClock(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return "00:00:00";
  const rounded = Math.floor(totalSeconds);
  const hrs = Math.floor(rounded / 3600);
  const mins = Math.floor((rounded % 3600) / 60);
  const secs = rounded % 60;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatRemainingDuration(remainingSeconds: number): string {
  if (!Number.isFinite(remainingSeconds) || remainingSeconds <= 0) return "";
  const mins = Math.max(1, Math.round(remainingSeconds / 60));
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hrs > 0) {
    return remMins > 0 ? `${hrs}h ${remMins}m left` : `${hrs}h left`;
  }
  return `${mins}m left`;
}
