import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { ADMIN_NO_STORE } from "@/lib/admin/auth";
import { getRecentProviderEvents } from "@/lib/observability/logger";
import {
  buildProviderCards,
  getProviderCatalogMetadata,
  getProviderPrioritySettings,
  ProviderPriorityValidationError,
} from "@/lib/providers/priority-settings";
import { getMovieProviderService } from "@/lib/providers/service";
import type { ApiProviderPrioritySettings } from "@/types/admin";
import type { ProviderKey } from "@/types/media";
import type { ProviderHealthStatus } from "@/types/provider";

async function resolveActorEmail(
  adminClient: SupabaseClient | null | undefined,
  settings: ApiProviderPrioritySettings
): Promise<string | null> {
  if (settings.updatedByEmail) return settings.updatedByEmail;
  if (!adminClient || !settings.updatedBy) return null;
  try {
    const res = await adminClient.auth.admin.getUserById(settings.updatedBy);
    return res.data?.user?.email ?? null;
  } catch {
    return null;
  }
}

export async function buildAdminProviderPayload(options: {
  adminClient?: SupabaseClient | null;
  settings?: ApiProviderPrioritySettings;
  probeResult?: Record<ProviderKey, ProviderHealthStatus> | null;
  forceRefresh?: boolean;
}) {
  const service = getMovieProviderService();
  const settings =
    options.settings ??
    (await getProviderPrioritySettings({
      client: options.adminClient,
      forceRefresh: options.forceRefresh,
    }));
  const diagnostics = service.getDiagnostics();
  const catalog = getProviderCatalogMetadata();
  const [providers, updatedByEmail] = await Promise.all([
    buildProviderCards({
      settings,
      circuits: diagnostics.circuits,
      adminClient: options.adminClient,
    }),
    resolveActorEmail(options.adminClient, settings),
  ]);

  return {
    primaryProvider: settings.primaryProvider,
    secondaryProvider: settings.secondaryProvider,
    updatedAt: settings.updatedAt,
    updatedBy: settings.updatedBy,
    updatedByEmail,
    source: settings.source,
    endpoints: {
      primaryHost: catalog[settings.primaryProvider].baseUrl,
      fallbackHost: catalog[settings.secondaryProvider].baseUrl,
    },
    providers,
    diagnostics,
    probeResult: options.probeResult ?? null,
    recentEvents: getRecentProviderEvents(40),
  };
}

export function mapPriorityErrorToResponse(err: unknown): NextResponse {
  if (err instanceof ProviderPriorityValidationError) {
    const status =
      err.code === "SCHEMA_PENDING" || err.code === "DB_UNAVAILABLE"
        ? 503
        : err.code === "SAVE_FAILED"
          ? 500
          : 400;
    return NextResponse.json(
      { error: err.message, code: err.code },
      { status, headers: ADMIN_NO_STORE }
    );
  }

  return NextResponse.json(
    {
      error:
        err instanceof Error
          ? err.message
          : "Unexpected error updating provider priority.",
    },
    { status: 500, headers: ADMIN_NO_STORE }
  );
}
