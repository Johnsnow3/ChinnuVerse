import { NextRequest, NextResponse } from "next/server";
import { ADMIN_NO_STORE, requireAdminApiAccess } from "@/lib/admin/auth";
import {
  getProviderCatalogMetadata,
  getProviderPrioritySettings,
} from "@/lib/providers/priority-settings";
import { getMovieProviderService } from "@/lib/providers/service";
import { getRecentProviderEvents } from "@/lib/observability/logger";
import { isSchemaMissingError } from "@/lib/library/supabase-repo";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireAdminApiAccess(request, {
    rateLimitKey: "overview",
    limit: 60,
  });
  if ("error" in auth) return auth.error;

  const providerService = getMovieProviderService();
  const diagnostics = providerService.getDiagnostics();
  const recentEvents = getRecentProviderEvents(20);
  const prioritySettings = await getProviderPrioritySettings({
    client: auth.adminClient,
  });
  const catalog = getProviderCatalogMetadata();

  let schemaPending = false;
  let counts = {
    users: 0,
    admins: 0,
    watchlistItems: 0,
    watchedItems: 0,
    progressItems: 0,
    downloadRecords: 0,
    collections: 0,
    activeAnnouncements: 0,
  };
  let recentAudit: Array<Record<string, unknown>> = [];

  if (auth.adminClient) {
    try {
      const [
        usersRes,
        rolesRes,
        wlRes,
        wdRes,
        prRes,
        dlRes,
        colRes,
        annRes,
        auditRes,
      ] = await Promise.all([
        auth.adminClient.auth.admin.listUsers({ page: 1, perPage: 200 }),
        auth.adminClient.from("user_roles").select("role"),
        auth.adminClient.from("watchlist_items").select("id", { count: "exact", head: true }),
        auth.adminClient.from("watched_items").select("id", { count: "exact", head: true }),
        auth.adminClient.from("playback_progress").select("id", { count: "exact", head: true }),
        auth.adminClient.from("download_history").select("id", { count: "exact", head: true }),
        auth.adminClient.from("collections").select("id", { count: "exact", head: true }),
        auth.adminClient
          .from("announcements")
          .select("id", { count: "exact", head: true })
          .eq("active", true),
        auth.adminClient
          .from("admin_audit_log")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(8),
      ]);

      if (rolesRes.status === 404 || isSchemaMissingError(rolesRes.error)) {
        schemaPending = true;
      }

      const authUsers = usersRes.data?.users ?? [];
      const adminCount = (rolesRes.data ?? []).filter(
        (r) => r.role === "admin"
      ).length;

      counts = {
        users: authUsers.length,
        admins: adminCount,
        watchlistItems: wlRes.count ?? 0,
        watchedItems: wdRes.count ?? 0,
        progressItems: prRes.count ?? 0,
        downloadRecords: dlRes.count ?? 0,
        collections: colRes.count ?? 0,
        activeAnnouncements: annRes.count ?? 0,
      };

      if (!auditRes.error && Array.isArray(auditRes.data)) {
        recentAudit = auditRes.data;
      }
    } catch {
      schemaPending = true;
    }
  }

  return NextResponse.json(
    {
      schemaPending,
      counts,
      providerPriority: {
        primaryProvider: prioritySettings.primaryProvider,
        secondaryProvider: prioritySettings.secondaryProvider,
        primaryName: catalog[prioritySettings.primaryProvider].name,
        secondaryName: catalog[prioritySettings.secondaryProvider].name,
      },
      providerDiagnostics: diagnostics,
      recentProviderEvents: recentEvents,
      recentAudit,
      checkedAt: new Date().toISOString(),
    },
    { headers: ADMIN_NO_STORE }
  );
}
