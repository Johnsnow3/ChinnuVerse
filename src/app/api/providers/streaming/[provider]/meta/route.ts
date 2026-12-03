import { NextRequest, NextResponse } from "next/server";
import { getStreamingTitleMeta } from "@/features/provider-streaming/server/chinnuapis-client";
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
  const limited = handleStreamingApiRateLimit(request, "streaming-meta", 120);
  if (limited) return limited;

  const { provider } = await context.params;
  const resolved = requireAllowedProvider(provider);
  if ("errorResponse" in resolved) return resolved.errorResponse;

  const link = (request.nextUrl.searchParams.get("link") ?? "").trim();
  if (!link) {
    return NextResponse.json(
      {
        success: false,
        error: { code: "MISSING_LINK", message: "Query parameter link is required." },
      },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  try {
    const meta = await getStreamingTitleMeta({
      provider: resolved.providerId,
      link,
      signal: request.signal,
    });
    return NextResponse.json(
      { success: true, provider: resolved.providerId, link, data: meta },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  } catch (err) {
    return mapStreamingApiError(err);
  }
}
