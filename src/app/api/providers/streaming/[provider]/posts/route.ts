import { NextRequest, NextResponse } from "next/server";
import { getStreamingProviderPosts } from "@/features/provider-streaming/server/chinnuapis-client";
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
  const limited = handleStreamingApiRateLimit(request, "streaming-posts", 120);
  if (limited) return limited;

  const { provider } = await context.params;
  const resolved = requireAllowedProvider(provider);
  if ("errorResponse" in resolved) return resolved.errorResponse;

  const filter = (request.nextUrl.searchParams.get("filter") ?? "").trim();
  const pageRaw = Number(request.nextUrl.searchParams.get("page") ?? "1");
  const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.floor(pageRaw) : 1;

  try {
    const posts = await getStreamingProviderPosts({
      provider: resolved.providerId,
      filter,
      page,
      signal: request.signal,
    });
    return NextResponse.json(
      {
        success: true,
        provider: resolved.providerId,
        filter,
        page,
        data: posts,
      },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  } catch (err) {
    return mapStreamingApiError(err);
  }
}
