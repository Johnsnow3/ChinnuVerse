import { NextRequest, NextResponse } from "next/server";
import {
  getStreamingProviderInfo,
  getStreamingProviderStatus,
} from "@/features/provider-streaming/server/chinnuapis-client";
import { listRegisteredProviders } from "@/features/provider-streaming/server/registry";
import {
  PRIVATE_NO_STORE_HEADERS,
  handleStreamingApiRateLimit,
} from "@/features/provider-streaming/server/route-helpers";
import type { ProviderDirectoryItem } from "@/features/provider-streaming/types";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const limited = handleStreamingApiRateLimit(request, "streaming-list", 60);
  if (limited) return limited;

  const entries = listRegisteredProviders();

  const items: ProviderDirectoryItem[] = await Promise.all(
    entries.map(async (entry) => {
      const [infoRes, statusRes] = await Promise.allSettled([
        getStreamingProviderInfo(entry.providerId, request.signal),
        getStreamingProviderStatus(entry.providerId, request.signal),
      ]);

      return {
        providerId: entry.providerId,
        displayName: entry.displayName,
        tagline: entry.tagline,
        cardAspect: entry.cardAspect,
        brandAccentHex: entry.brandAccentHex,
        brandTintClass: entry.brandTintClass,
        apiInfo: infoRes.status === "fulfilled" ? infoRes.value : null,
        status: statusRes.status === "fulfilled" ? statusRes.value : null,
        error:
          infoRes.status === "rejected"
            ? infoRes.reason instanceof Error
              ? infoRes.reason.message
              : "Provider unreachable"
            : undefined,
      };
    })
  );

  return NextResponse.json(
    {
      success: true,
      providers: items,
    },
    { headers: PRIVATE_NO_STORE_HEADERS }
  );
}
