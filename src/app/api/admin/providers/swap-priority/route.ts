import { NextRequest, NextResponse } from "next/server";
import { ADMIN_NO_STORE, requireAdminApiAccess } from "@/lib/admin/auth";
import {
  buildAdminProviderPayload,
  mapPriorityErrorToResponse,
} from "@/lib/providers/admin-response";
import { swapProviderPriority } from "@/lib/providers/priority-settings";
import { getMovieProviderService } from "@/lib/providers/service";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const auth = await requireAdminApiAccess(request, {
    rateLimitKey: "providers-swap",
    limit: 20,
  });
  if ("error" in auth) return auth.error;

  const service = getMovieProviderService();

  try {
    const updated = await swapProviderPriority({
      actorUserId: auth.user.id,
      actorEmail: auth.user.email ?? null,
      adminClient: auth.adminClient,
      onApplied: () => service.clearCache(),
    });

    const payload = await buildAdminProviderPayload({
      adminClient: auth.adminClient,
      settings: updated,
    });

    return NextResponse.json({ ok: true, ...payload }, { headers: ADMIN_NO_STORE });
  } catch (err) {
    return mapPriorityErrorToResponse(err);
  }
}
