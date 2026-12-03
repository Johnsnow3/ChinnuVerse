import { NextRequest, NextResponse } from "next/server";
import { getStreamingEpisodes } from "@/features/provider-streaming/server/chinnuapis-client";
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
  const limited = handleStreamingApiRateLimit(request, "streaming-episodes", 120);
  if (limited) return limited;

  const { provider } = await context.params;
  const resolved = requireAllowedProvider(provider);
  if ("errorResponse" in resolved) return resolved.errorResponse;

  const episodesUrl = (request.nextUrl.searchParams.get("url") ?? "").trim();
  if (!episodesUrl) {
    return NextResponse.json(
      {
        success: false,
        error: { code: "MISSING_URL", message: "Query parameter url is required." },
      },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  try {
    const episodes = await getStreamingEpisodes({
      provider: resolved.providerId,
      episodesUrl,
      signal: request.signal,
    });
    return NextResponse.json(
      { success: true, provider: resolved.providerId, url: episodesUrl, data: episodes },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  } catch (err) {
    return mapStreamingApiError(err);
  }
}
