import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  ADMIN_NO_STORE,
  requireAdminApiAccess,
  writeAdminAuditLog,
} from "@/lib/admin/auth";
import {
  getPublicSiteConfig,
  invalidateSiteConfigCache,
} from "@/lib/site/config";
import { isSchemaMissingError } from "@/lib/library/supabase-repo";

export const dynamic = "force-dynamic";

const settingsUpdateSchema = z.object({
  branding: z
    .object({
      siteName: z.string().trim().min(1).max(60),
      tagline: z.string().trim().min(1).max(120),
      creator: z.string().trim().min(1).max(80),
      telegramChannelUrl: z
        .string()
        .url()
        .refine((u) => u.startsWith("https://"), "HTTPS URL required"),
    })
    .optional(),
  featureFlags: z
    .object({
      downloads_enabled: z.boolean(),
      guest_mode_enabled: z.boolean(),
      maintenance_mode: z.boolean(),
      safe_discovery_filter: z.boolean(),
    })
    .optional(),
  legalLinks: z
    .object({
      privacyPath: z.string().trim().min(1).max(120),
      termsPath: z.string().trim().min(1).max(120),
      contactUrl: z.string().trim().min(1).max(200),
    })
    .optional(),
});

export async function GET(request: NextRequest) {
  const auth = await requireAdminApiAccess(request, {
    rateLimitKey: "settings-get",
    limit: 60,
  });
  if ("error" in auth) return auth.error;

  const current = await getPublicSiteConfig();
  return NextResponse.json(current, { headers: ADMIN_NO_STORE });
}

export async function PUT(request: NextRequest) {
  const auth = await requireAdminApiAccess(request, {
    rateLimitKey: "settings-put",
    limit: 20,
  });
  if ("error" in auth) return auth.error;

  if (!auth.adminClient) {
    return NextResponse.json(
      { error: "Service role client required." },
      { status: 503, headers: ADMIN_NO_STORE }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400, headers: ADMIN_NO_STORE });
  }

  const parsed = settingsUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid settings payload." },
      { status: 400, headers: ADMIN_NO_STORE }
    );
  }

  const upserts: Array<{ key: string; value: unknown; updated_by: string }> = [];
  if (parsed.data.branding) {
    upserts.push({
      key: "site_branding",
      value: parsed.data.branding,
      updated_by: auth.user.id,
    });
  }
  if (parsed.data.featureFlags) {
    upserts.push({
      key: "feature_flags",
      value: parsed.data.featureFlags,
      updated_by: auth.user.id,
    });
  }
  if (parsed.data.legalLinks) {
    upserts.push({
      key: "legal_links",
      value: parsed.data.legalLinks,
      updated_by: auth.user.id,
    });
  }

  if (upserts.length === 0) {
    return NextResponse.json({ error: "No allowlisted settings keys provided." }, { status: 400, headers: ADMIN_NO_STORE });
  }

  const { error, status } = await auth.adminClient
    .from("site_settings")
    .upsert(upserts, { onConflict: "key" });

  if (status === 404 || isSchemaMissingError(error)) {
    return NextResponse.json(
      { error: "Database schema migrations are pending.", code: "SCHEMA_PENDING" },
      { status: 503, headers: ADMIN_NO_STORE }
    );
  }
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400, headers: ADMIN_NO_STORE });
  }

  invalidateSiteConfigCache();
  await writeAdminAuditLog({
    actorUserId: auth.user.id,
    action: "update_site_settings",
    targetType: "site_settings",
    targetId: upserts.map((u) => u.key).join(","),
    safeMetadata: parsed.data as Record<string, unknown>,
    adminClient: auth.adminClient,
  });

  const updated = await getPublicSiteConfig();
  return NextResponse.json(updated, { headers: ADMIN_NO_STORE });
}
