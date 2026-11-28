import { BRAND } from "@/lib/env.public";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type {
  AdminAnnouncementRecord,
  AdminCollectionRecord,
  LegalLinksSettings,
  SiteBrandingSettings,
  SiteFeatureFlags,
} from "@/types/admin";

export interface PublicSiteConfig {
  branding: SiteBrandingSettings;
  featureFlags: SiteFeatureFlags;
  legalLinks: LegalLinksSettings;
  announcements: AdminAnnouncementRecord[];
}

const DEFAULT_BRANDING: SiteBrandingSettings = {
  siteName: BRAND.name,
  tagline: BRAND.tagline,
  creator: BRAND.creator,
  telegramChannelUrl: BRAND.telegramChannelUrl,
};

export const DEFAULT_FEATURE_FLAGS: SiteFeatureFlags = {
  downloads_enabled: true,
  guest_mode_enabled: true,
  maintenance_mode: false,
  safe_discovery_filter: true,
};

const DEFAULT_LEGAL_LINKS: LegalLinksSettings = {
  privacyPath: "/privacy",
  termsPath: "/terms",
  contactUrl: BRAND.telegramUrl,
};

let cachedPublicConfig: { value: PublicSiteConfig; expiresAt: number } | null =
  null;
let cachedPublishedCollections: {
  value: AdminCollectionRecord[];
  expiresAt: number;
} | null = null;

export function invalidateSiteConfigCache(): void {
  cachedPublicConfig = null;
  cachedPublishedCollections = null;
}

export async function getPublicSiteConfig(): Promise<PublicSiteConfig> {
  const now = Date.now();
  if (cachedPublicConfig && now < cachedPublicConfig.expiresAt) {
    return cachedPublicConfig.value;
  }

  const defaults: PublicSiteConfig = {
    branding: DEFAULT_BRANDING,
    featureFlags: DEFAULT_FEATURE_FLAGS,
    legalLinks: DEFAULT_LEGAL_LINKS,
    announcements: [],
  };

  if (process.env.VITEST) {
    cachedPublicConfig = { value: defaults, expiresAt: now + 15_000 };
    return defaults;
  }

  const client = createSupabaseAdminClient();
  if (!client) {
    cachedPublicConfig = { value: defaults, expiresAt: now + 15_000 };
    return defaults;
  }

  try {
    const nowIso = new Date().toISOString();
    const [settingsRes, annRes] = await Promise.all([
      client
        .from("site_settings")
        .select("key, value")
        .in("key", ["site_branding", "feature_flags", "legal_links"]),
      client
        .from("announcements")
        .select("*")
        .eq("active", true)
        .order("created_at", { ascending: false })
        .limit(5),
    ]);

    if (!settingsRes.error && Array.isArray(settingsRes.data)) {
      for (const row of settingsRes.data) {
        const val = row.value as Record<string, unknown> | null;
        if (!val) continue;
        if (row.key === "site_branding") {
          defaults.branding = {
            siteName: String(val.siteName || DEFAULT_BRANDING.siteName),
            tagline: String(val.tagline || DEFAULT_BRANDING.tagline),
            creator: String(val.creator || DEFAULT_BRANDING.creator),
            telegramChannelUrl: String(
              val.telegramChannelUrl || DEFAULT_BRANDING.telegramChannelUrl
            ),
          };
        } else if (row.key === "feature_flags") {
          defaults.featureFlags = {
            downloads_enabled:
              typeof val.downloads_enabled === "boolean"
                ? val.downloads_enabled
                : true,
            guest_mode_enabled:
              typeof val.guest_mode_enabled === "boolean"
                ? val.guest_mode_enabled
                : true,
            maintenance_mode:
              typeof val.maintenance_mode === "boolean"
                ? val.maintenance_mode
                : false,
            safe_discovery_filter:
              typeof val.safe_discovery_filter === "boolean"
                ? val.safe_discovery_filter
                : true,
          };
        } else if (row.key === "legal_links") {
          defaults.legalLinks = {
            privacyPath: String(
              val.privacyPath || DEFAULT_LEGAL_LINKS.privacyPath
            ),
            termsPath: String(val.termsPath || DEFAULT_LEGAL_LINKS.termsPath),
            contactUrl: String(
              val.contactUrl || DEFAULT_LEGAL_LINKS.contactUrl
            ),
          };
        }
      }
    }

    if (!annRes.error && Array.isArray(annRes.data)) {
      defaults.announcements = annRes.data
        .filter((row) => {
          const startsOk = !row.starts_at || String(row.starts_at) <= nowIso;
          const endsOk = !row.ends_at || String(row.ends_at) >= nowIso;
          return startsOk && endsOk;
        })
        .map((row) => ({
          id: String(row.id),
          title: String(row.title),
          body: String(row.body),
          active: Boolean(row.active),
          startsAt: row.starts_at ? String(row.starts_at) : null,
          endsAt: row.ends_at ? String(row.ends_at) : null,
          createdAt: String(row.created_at),
          updatedAt: String(row.updated_at),
        }));
    }
  } catch {
    // Fallback cleanly to defaults
  }

  cachedPublicConfig = { value: defaults, expiresAt: now + 20_000 };
  return defaults;
}

export async function getPublishedCollections(): Promise<
  AdminCollectionRecord[]
> {
  const now = Date.now();
  if (
    cachedPublishedCollections &&
    now < cachedPublishedCollections.expiresAt
  ) {
    return cachedPublishedCollections.value;
  }

  if (process.env.VITEST) {
    return [];
  }

  const client = createSupabaseAdminClient();
  if (!client) return [];

  try {
    const nowIso = new Date().toISOString();
    const { data: cols, error } = await client
      .from("collections")
      .select("*, collection_items(*)")
      .not("published_at", "is", null)
      .lte("published_at", nowIso)
      .order("display_order", { ascending: true })
      .limit(12);

    if (error || !Array.isArray(cols)) return [];

    const mapped: AdminCollectionRecord[] = cols.map((c) => {
      const rawItems = Array.isArray(c.collection_items)
        ? (c.collection_items as Array<Record<string, unknown>>)
        : [];
      return {
        id: String(c.id),
        title: String(c.title),
        slug: String(c.slug),
        description: c.description ? String(c.description) : null,
        posterUrl: c.poster_url ? String(c.poster_url) : null,
        isFeatured: Boolean(c.is_featured),
        displayOrder: Number(c.display_order ?? 0),
        publishedAt: c.published_at ? String(c.published_at) : null,
        createdAt: String(c.created_at),
        updatedAt: String(c.updated_at),
        items: rawItems
          .sort(
            (a, b) =>
              Number(a.display_order ?? 0) - Number(b.display_order ?? 0)
          )
          .map((item) => ({
            id: String(item.id),
            collectionId: String(item.collection_id),
            providerKey:
              item.provider_key === "jsmoviebox" ? "jsmoviebox" : "moviebox",
            subjectId: String(item.subject_id),
            detailPath: item.detail_path ? String(item.detail_path) : null,
            mediaType:
              item.media_type === "movie" || item.media_type === "series"
                ? item.media_type
                : "unknown",
            titleSnapshot: String(item.title_snapshot),
            posterSnapshot: item.poster_snapshot
              ? String(item.poster_snapshot)
              : null,
            displayOrder: Number(item.display_order ?? 0),
          })),
      };
    });

    cachedPublishedCollections = { value: mapped, expiresAt: now + 20_000 };
    return mapped;
  } catch {
    return [];
  }
}
