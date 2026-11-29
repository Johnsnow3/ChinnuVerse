import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  ADMIN_NO_STORE,
  requireAdminApiAccess,
  writeAdminAuditLog,
} from "@/lib/admin/auth";
import { buildAdminProviderPayload } from "@/lib/providers/admin-response";
import { getMovieProviderService } from "@/lib/providers/service";

export const dynamic = "force-dynamic";

const providerActionSchema = z.object({
  action: z.enum(["clear_cache", "probe_now"]),
});

export async function GET(request: NextRequest) {
  const auth = await requireAdminApiAccess(request, {
    rateLimitKey: "providers-get",
    limit: 60,
  });
  if ("error" in auth) return auth.error;

  const service = getMovieProviderService();
  const probe = request.nextUrl.searchParams.get("probe") === "1";
  const probeResult = probe
    ? await service.probeProviders(auth.adminClient)
    : null;

  const payload = await buildAdminProviderPayload({
    adminClient: auth.adminClient,
    probeResult,
    forceRefresh: true,
  });

  return NextResponse.json(payload, { headers: ADMIN_NO_STORE });
}

export async function POST(request: NextRequest) {
  const auth = await requireAdminApiAccess(request, {
    rateLimitKey: "providers-action",
    limit: 20,
  });
  if ("error" in auth) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body." },
      { status: 400, headers: ADMIN_NO_STORE }
    );
  }

  const parsed = providerActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid provider action." },
      { status: 400, headers: ADMIN_NO_STORE }
    );
  }

  const service = getMovieProviderService();

  if (parsed.data.action === "clear_cache") {
    service.clearCache();
    await writeAdminAuditLog({
      actorUserId: auth.user.id,
      action: "clear_provider_cache",
      targetType: "provider_cache",
      targetId: "memory_ttl_cache",
      adminClient: auth.adminClient,
    });

    return NextResponse.json(
      {
        ok: true,
        action: "clear_cache",
        diagnostics: service.getDiagnostics(),
      },
      { headers: ADMIN_NO_STORE }
    );
  }

  const probeResult = await service.probeProviders(auth.adminClient);
  await writeAdminAuditLog({
    actorUserId: auth.user.id,
    action: "probe_providers",
    targetType: "providers",
    targetId: "healthcheck",
    safeMetadata: {
      movieboxHealthy: probeResult.moviebox.healthy,
      jsmovieboxHealthy: probeResult.jsmoviebox.healthy,
    },
    adminClient: auth.adminClient,
  });

  const payload = await buildAdminProviderPayload({
    adminClient: auth.adminClient,
    probeResult,
  });

  return NextResponse.json(
    {
      ok: true,
      action: "probe_now",
      ...payload,
    },
    { headers: ADMIN_NO_STORE }
  );
}
