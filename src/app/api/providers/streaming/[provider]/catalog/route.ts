import { NextRequest, NextResponse } from "next/server";
import { getStreamingProviderCatalog } from "@/features/provider-streaming/server/chinnuapis-client";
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
  const limited = handleStreamingApiRateLimit(request, "streaming-catalog", 90);
  if (limited) return limited;

  const { provider } = await context.params;
  const resolved = requireAllowedProvider(provider);
  if ("errorResponse" in resolved) return resolved.errorResponse;

  try {
    const shelves = await getStreamingProviderCatalog(
      resolved.providerId,
      request.signal
    );
    return NextResponse.json(
      { success: true, provider: resolved.providerId, data: shelves },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  } catch (err) {
    return mapStreamingApiError(err);
  }
}
