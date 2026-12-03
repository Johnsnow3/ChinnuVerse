import { NextRequest, NextResponse } from "next/server";
import { searchStreamingProvider } from "@/features/provider-streaming/server/chinnuapis-client";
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
  const limited = handleStreamingApiRateLimit(request, "streaming-search", 90);
  if (limited) return limited;

  const { provider } = await context.params;
  const resolved = requireAllowedProvider(provider);
  if ("errorResponse" in resolved) return resolved.errorResponse;

  const q = (request.nextUrl.searchParams.get("q") ?? "").trim();
  if (!q) {
    return NextResponse.json(
      {
        success: false,
        error: { code: "MISSING_QUERY", message: "Search query q is required." },
      },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const pageRaw = Number(request.nextUrl.searchParams.get("page") ?? "1");
  const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.floor(pageRaw) : 1;

  try {
    const results = await searchStreamingProvider({
      provider: resolved.providerId,
      query: q,
      page,
      signal: request.signal,
    });
    return NextResponse.json(
      {
        success: true,
        provider: resolved.providerId,
        q,
        page,
        data: results,
      },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  } catch (err) {
    return mapStreamingApiError(err);
  }
}
