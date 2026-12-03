import type { Metadata } from "next";
import { BRAND } from "@/lib/env.public";

export const PRODUCTION_SITE_URL = "https://chinnuverse.up.railway.app";

/**
 * Resolves the canonical public ChinnuVerse origin, ensuring production links
 * and social crawlers receive the stable ChinnuVerse domain rather than ephemeral hosts.
 */
export function getCanonicalSiteUrl(): string {
  const candidates = [
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.APP_BASE_URL,
    process.env.RAILWAY_PUBLIC_DOMAIN
      ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`
      : undefined,
  ];

  for (const raw of candidates) {
    if (!raw) continue;
    try {
      const u = new URL(raw.trim());
      const host = u.hostname.toLowerCase();
      if (
        (u.protocol === "https:" || u.protocol === "http:") &&
        host !== "localhost" &&
        host !== "127.0.0.1" &&
        !host.endsWith(".local")
      ) {
        return u.origin.replace(/\/+$/, "");
      }
    } catch {
      // Ignore malformed candidate
    }
  }

  return PRODUCTION_SITE_URL;
}

const PRIVATE_OR_LOCAL_HOST =
  /^(localhost|127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.|::1$)/i;

/**
 * Accepts only public HTTPS artwork URLs without sensitive stream/auth query params.
 */
export function sanitizePublicArtworkUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") return null;
    if (PRIVATE_OR_LOCAL_HOST.test(parsed.hostname)) return null;
    if (parsed.username || parsed.password) return null;
    const loweredSearch = parsed.search.toLowerCase();
    if (
      loweredSearch.includes("token=") ||
      loweredSearch.includes("signature=") ||
      loweredSearch.includes("sign=") ||
      loweredSearch.includes("cookie=") ||
      loweredSearch.includes("key-pair-id=")
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export interface BuildShareMetadataInput {
  title: string;
  description?: string;
  canonicalPath: string;
  ogType?: "website" | "video.movie" | "video.tv_show";
  badge?: string;
  year?: number | string;
  rating?: number;
  artworkUrl?: string | null;
  imageType?: "home" | "movie" | "series" | "ott";
}

/**
 * Generates consistent, crawler-accessible Open Graph + Twitter summary_large_image metadata
 * anchored to canonical public URLs and composed 1200x630 ChinnuVerse share cards.
 */
export function buildShareMetadata(input: BuildShareMetadataInput): Metadata {
  const siteUrl = getCanonicalSiteUrl();
  const normalizedPath = input.canonicalPath.startsWith("/")
    ? input.canonicalPath
    : `/${input.canonicalPath}`;
  const canonicalUrl = `${siteUrl}${normalizedPath}`;
  const cleanTitle = input.title.trim() || BRAND.name;
  const cleanDescription =
    (input.description || "").trim().slice(0, 200) || BRAND.productPromise;

  const ogParams = new URLSearchParams();
  ogParams.set("title", cleanTitle.slice(0, 100));
  ogParams.set("subtitle", cleanDescription.slice(0, 140));
  ogParams.set("type", input.imageType ?? "home");
  if (input.badge) ogParams.set("badge", input.badge.slice(0, 32));
  if (input.year) ogParams.set("year", String(input.year).slice(0, 8));
  if (typeof input.rating === "number" && input.rating > 0) {
    ogParams.set("rating", input.rating.toFixed(1));
  }
  const safeArt = sanitizePublicArtworkUrl(input.artworkUrl);
  if (safeArt) {
    ogParams.set("artwork", safeArt);
  }

  const shareImageUrl = `${siteUrl}/api/og?${ogParams.toString()}`;

  return {
    title: cleanTitle,
    description: cleanDescription,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      type: input.ogType ?? "website",
      title: cleanTitle,
      description: cleanDescription,
      url: canonicalUrl,
      siteName: BRAND.name,
      images: [
        {
          url: shareImageUrl,
          width: 1200,
          height: 630,
          alt: cleanTitle,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: cleanTitle,
      description: cleanDescription,
      images: [shareImageUrl],
    },
  };
}
