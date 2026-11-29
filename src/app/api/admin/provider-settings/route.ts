import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ADMIN_NO_STORE, requireAdminApiAccess } from "@/lib/admin/auth";
import {
  buildAdminProviderPayload,
  mapPriorityErrorToResponse,
} from "@/lib/providers/admin-response";
import { updateProviderPriority } from "@/lib/providers/priority-settings";
import { getMovieProviderService } from "@/lib/providers/service";

export const dynamic = "force-dynamic";

const putPrioritySchema = z
  .object({
    primaryProvider: z.string().trim().min(1).optional(),
    secondaryProvider: z.string().trim().min(1).optional(),
    primary_provider: z.string().trim().min(1).optional(),
    secondary_provider: z.string().trim().min(1).optional(),
  })
  .strict();

export async function GET(request: NextRequest) {
  const auth = await requireAdminApiAccess(request, {
    rateLimitKey: "provider-settings-get",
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

export async function PUT(request: NextRequest) {
  const auth = await requireAdminApiAccess(request, {
    rateLimitKey: "provider-settings-put",
    limit: 20,
  });
  if ("error" in auth) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400, headers: ADMIN_NO_STORE }
    );
  }

  const parsed = putPrioritySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          "Invalid provider configuration payload. Only primaryProvider and secondaryProvider are accepted.",
      },
      { status: 400, headers: ADMIN_NO_STORE }
    );
  }

  const primaryProvider =
    parsed.data.primaryProvider ?? parsed.data.primary_provider;
  const secondaryProvider =
    parsed.data.secondaryProvider ?? parsed.data.secondary_provider;

  if (!primaryProvider) {
    return NextResponse.json(
      { error: "primaryProvider is required." },
      { status: 400, headers: ADMIN_NO_STORE }
    );
  }

  const service = getMovieProviderService();

  try {
    const updated = await updateProviderPriority({
      primaryProvider,
      secondaryProvider,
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
