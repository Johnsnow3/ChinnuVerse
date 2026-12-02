import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_NO_STORE,
  requireAdminApiAccess,
  writeAdminAuditLog,
} from "@/lib/admin/auth";
import { buildAdminProviderPayload } from "@/lib/providers/admin-response";
import { isSupportedProvider } from "@/lib/providers/priority-settings";
import { getMovieProviderService } from "@/lib/providers/service";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ provider: string }> }
) {
  const auth = await requireAdminApiAccess(request, {
    rateLimitKey: "provider-health-post",
    limit: 30,
  });
  if ("error" in auth) return auth.error;

  const { provider } = await context.params;
  if (!isSupportedProvider(provider)) {
    return NextResponse.json(
      {
        error:
          "Unsupported or disabled provider. ChinnuVerse uses JSMovieBox API exclusively.",
        code: "SINGLE_PROVIDER_ENFORCED",
      },
      { status: 400, headers: ADMIN_NO_STORE }
    );
  }

  const service = getMovieProviderService();
  const probe = await service.probeProvider(provider, auth.adminClient);

  await writeAdminAuditLog({
    actorUserId: auth.user.id,
    action: "check_provider_health",
    targetType: "provider",
    targetId: provider,
    safeMetadata: {
      healthy: probe.healthy,
      latencyMs: probe.latencyMs ?? null,
      statusCode: probe.statusCode ?? null,
    },
    adminClient: auth.adminClient,
  });

  const payload = await buildAdminProviderPayload({
    adminClient: auth.adminClient,
    probeResult: null,
  });

  return NextResponse.json(
    { ok: true, provider, probe, ...payload },
    { headers: ADMIN_NO_STORE }
  );
}
