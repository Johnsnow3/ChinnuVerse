import { NextRequest, NextResponse } from "next/server";
import { resolveStreamingSources } from "@/features/provider-streaming/server/chinnuapis-client";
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
  const limited = handleStreamingApiRateLimit(request, "streaming-resolve", 90);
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

  const mediaType = (request.nextUrl.searchParams.get("type") ?? "movie").trim() || "movie";
  const download = request.nextUrl.searchParams.get("download") === "true";

  try {
    const servers = await resolveStreamingSources({
      provider: resolved.providerId,
      link,
      type: mediaType,
      download,
      signal: request.signal,
    });

    return NextResponse.json(
      {
        success: true,
        provider: resolved.providerId,
        type: mediaType,
        download,
        servers,
      },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  } catch (err) {
    return mapStreamingApiError(err);
  }
}
