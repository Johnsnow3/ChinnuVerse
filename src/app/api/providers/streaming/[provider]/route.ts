import { NextRequest, NextResponse } from "next/server";
import { getStreamingProviderInfo } from "@/features/provider-streaming/server/chinnuapis-client";
import { getProviderRegistryEntry } from "@/features/provider-streaming/server/registry";
import {
  PRIVATE_NO_STORE_HEADERS,
  handleStreamingApiRateLimit,
  mapStreamingApiError,
  requireAllowedProvider,
} from "@/features/provider-streaming/server/route-helpers";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ provider: string }> }
) {
  const limited = handleStreamingApiRateLimit(request, "streaming-info", 90);
  if (limited) return limited;

  const { provider } = await context.params;
  const resolved = requireAllowedProvider(provider);
  if ("errorResponse" in resolved) return resolved.errorResponse;

  try {
    const info = await getStreamingProviderInfo(
      resolved.providerId,
      request.signal
    );
    const registry = getProviderRegistryEntry(resolved.providerId);
    return NextResponse.json(
      {
        success: true,
        registry: {
          providerId: registry.providerId,
          displayName: registry.displayName,
          tagline: registry.tagline,
          cardAspect: registry.cardAspect,
        },
        provider: info,
      },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  } catch (err) {
    return mapStreamingApiError(err);
  }
}
