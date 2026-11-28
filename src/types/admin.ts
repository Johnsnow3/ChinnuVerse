import type { MediaType, ProviderKey } from "@/types/media";
import type { UserRole } from "@/types/library";

export interface SiteBrandingSettings {
  siteName: string;
  tagline: string;
  creator: string;
  telegramChannelUrl: string;
}

export interface SiteFeatureFlags {
  downloads_enabled: boolean;
  guest_mode_enabled: boolean;
  maintenance_mode: boolean;
  safe_discovery_filter: boolean;
}

export interface LegalLinksSettings {
  privacyPath: string;
  termsPath: string;
  contactUrl: string;
}

export interface AdminUserRecord {
  id: string;
  email: string | null;
  displayName: string;
  role: UserRole;
  emailConfirmed: boolean;
  bannedUntil: string | null;
  lastSignInAt: string | null;
  createdAt: string;
}

export interface AdminCollectionItemRecord {
  id?: string;
  collectionId?: string;
  providerKey: ProviderKey;
  subjectId: string;
  detailPath: string | null;
  mediaType: MediaType;
  titleSnapshot: string;
  posterSnapshot: string | null;
  displayOrder: number;
}

export interface AdminCollectionRecord {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  posterUrl: string | null;
  isFeatured: boolean;
  displayOrder: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  items: AdminCollectionItemRecord[];
}

export interface AdminAnnouncementRecord {
  id: string;
  title: string;
  body: string;
  active: boolean;
  startsAt: string | null;
  endsAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminAuditLogRecord {
  id: string;
  actorUserId: string | null;
  actorEmail?: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  safeMetadata: Record<string, unknown>;
  createdAt: string;
}
