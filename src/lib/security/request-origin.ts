import type { NextRequest } from "next/server";

const SAFE_HOST_PATTERN =
  /^(?:\[[a-fA-F0-9:]+\]|[a-zA-Z0-9.-]+)(?::\d{1,5})?$/;

function extractHostname(hostOrHostname: string): string {
  const lower = hostOrHostname.trim().toLowerCase();
  if (lower.startsWith("[")) {
    const endIdx = lower.indexOf("]");
    return endIdx > 1 ? lower.slice(1, endIdx) : "";
  }
  return lower.split(":")[0] ?? "";
}

function isWildcardBindHost(hostOrHostname: string): boolean {
  const hostname = extractHostname(hostOrHostname);
  return (
    !hostname ||
    hostname === "0.0.0.0" ||
    hostname === "::" ||
    hostname === "::0"
  );
}

function isLoopbackHost(hostOrHostname: string): boolean {
  const hostname = extractHostname(hostOrHostname);
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1"
  );
}

function parseSafeHeaderHost(raw: string | null): string | null {
  if (!raw) return null;
  const candidate = raw.split(",")[0]?.trim() ?? "";
  if (!candidate || !SAFE_HOST_PATTERN.test(candidate)) return null;
  if (isWildcardBindHost(candidate)) return null;
  return candidate;
}

function parseConfiguredOrigin(): URL | null {
  const raw = (
    process.env.APP_BASE_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    ""
  ).trim();
  if (!raw) return null;

  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (isWildcardBindHost(parsed.hostname)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseForwardedProto(
  request: NextRequest,
  fallbackIsHttps: boolean
): "http" | "https" {
  const raw = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  if (raw === "https" || raw === "http") return raw;
  return fallbackIsHttps ? "https" : "http";
}

/**
 * Resolves the public origin for server-side redirects behind reverse proxies
 * (e.g. Railway running `next start -H 0.0.0.0 -p ${PORT}`), avoiding `0.0.0.0`
 * bind addresses while preventing untrusted header spoofing when a canonical
 * non-local `APP_BASE_URL` / `NEXT_PUBLIC_APP_URL` is configured.
 */
export function resolvePublicOrigin(request: NextRequest): string {
  const headerHost =
    parseSafeHeaderHost(request.headers.get("x-forwarded-host")) ||
    parseSafeHeaderHost(request.headers.get("host"));

  const configured = parseConfiguredOrigin();

  // Preserve localhost development even if production env vars are set locally.
  if (headerHost && isLoopbackHost(headerHost)) {
    const proto = parseForwardedProto(
      request,
      request.nextUrl?.protocol === "https:"
    );
    return `${proto}://${headerHost}`;
  }

  // Prefer canonical configured URL in production to eliminate 0.0.0.0 & host spoofing.
  if (configured && !isLoopbackHost(configured.hostname)) {
    return configured.origin;
  }

  if (headerHost) {
    const proto = parseForwardedProto(
      request,
      request.nextUrl?.protocol === "https:"
    );
    return `${proto}://${headerHost}`;
  }

  if (
    request.nextUrl?.origin &&
    request.nextUrl.origin !== "null" &&
    !isWildcardBindHost(request.nextUrl.hostname)
  ) {
    return request.nextUrl.origin;
  }

  return configured?.origin || "http://localhost:3000";
}
