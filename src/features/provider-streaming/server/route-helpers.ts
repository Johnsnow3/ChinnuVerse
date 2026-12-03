import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { ChinnuApisError } from "./chinnuapis-client";
import { resolveAllowedProviderId } from "./registry";
import type { StreamingProviderId } from "../types";

export const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
} as const;

export function handleStreamingApiRateLimit(
  request: NextRequest,
  bucket: string,
  limit = 90
): NextResponse | null {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`${bucket}:${ip}`, limit, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "RATE_LIMITED",
          message: "Too many requests. Please slow down briefly.",
        },
      },
      { status: 429, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
  return null;
}

export function requireAllowedProvider(
  rawProvider: string
): { providerId: StreamingProviderId } | { errorResponse: NextResponse } {
  const providerId = resolveAllowedProviderId(rawProvider);
  if (!providerId) {
    return {
      errorResponse: NextResponse.json(
        {
          success: false,
          error: {
            code: "INVALID_PROVIDER",
            message: "Unsupported or unrecognized streaming provider.",
          },
        },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
      ),
    };
  }
  return { providerId };
}

export function mapStreamingApiError(err: unknown): NextResponse {
  if (err instanceof ChinnuApisError) {
    const status =
      err.statusCode >= 400 && err.statusCode < 600 ? err.statusCode : 502;
    return NextResponse.json(
      {
        success: false,
        error: {
          code: err.code,
          message: err.message,
          retryable: err.retryable,
        },
      },
      { status, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    {
      success: false,
      error: {
        code: "INTERNAL_STREAMING_ERROR",
        message: "Unable to process streaming provider request right now.",
        retryable: true,
      },
    },
    { status: 502, headers: PRIVATE_NO_STORE_HEADERS }
  );
}
