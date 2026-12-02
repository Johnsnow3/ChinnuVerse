/**
 * Strict SSRF guard, host allowlist, ID validation, and log sanitization for Live TV.
 * Never allows arbitrary user-supplied URLs or provider HTML/embed/watch URLs.
 */

export const LIVE_TV_API_ORIGIN = "https://livetgtv.lovable.app";

const PRIVATE_IPV4_PATTERNS = [
  /^127\./,
  /^10\./,
  /^0\./,
  /^169\.254\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
];

const RAW_IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const VALID_PUBLIC_DNS_HOST_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;

const CHANNEL_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const HEX_KEY_RE = /^[0-9a-fA-F]{16,64}$/;

export function isValidLiveTvChannelId(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  const clean = raw.trim();
  if (!clean || clean.includes("..")) return false;
  return CHANNEL_ID_RE.test(clean);
}

export function isValidClearKeyHex(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  return HEX_KEY_RE.test(raw.trim());
}

export function sanitizeLiveTvText(input: unknown, maxLen = 240): string {
  if (typeof input !== "string") return "";
  return input
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

export function isPrivateOrDisallowedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().trim();
  if (!host) return true;
  if (host.startsWith("[") || host.endsWith("]")) return true;
  if (
    host === "localhost" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }
  if (RAW_IPV4_RE.test(host)) return true;
  if (PRIVATE_IPV4_PATTERNS.some((re) => re.test(host))) return true;
  return !VALID_PUBLIC_DNS_HOST_RE.test(host);
}

export function isAllowedLiveTvStreamHost(hostname: string): boolean {
  return !isPrivateOrDisallowedHost(hostname);
}

export interface ValidatedLiveTvUrl {
  valid: boolean;
  url?: URL;
  reason?: string;
}

/**
 * Validates that a resolved Live TV stream/relay URL is HTTPS, has zero embedded credentials,
 * targets a reviewed streaming host, and never points to provider HTML/embed/watch pages.
 */
export function validateLiveTvMediaUrl(rawUrl: string): ValidatedLiveTvUrl {
  if (!rawUrl || typeof rawUrl !== "string") {
    return { valid: false, reason: "Empty stream URL" };
  }

  // Handle provider relative V2 proxy path safely only against LIVE_TV_API_ORIGIN
  let candidate = rawUrl.trim();
  if (candidate.startsWith("/api/public/")) {
    candidate = `${LIVE_TV_API_ORIGIN}${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { valid: false, reason: "Malformed stream URL" };
  }

  if (parsed.protocol !== "https:") {
    return { valid: false, reason: "Only HTTPS stream URLs are permitted" };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, reason: "Embedded URL credentials are forbidden" };
  }

  const host = parsed.hostname.toLowerCase();
  if (!isAllowedLiveTvStreamHost(host)) {
    return { valid: false, reason: `Stream host not allowlisted: ${host}` };
  }

  // Prevent provider HTML watch/embed pages from ever being treated as stream endpoints
  if (host === "livetgtv.lovable.app") {
    if (!parsed.pathname.startsWith("/api/public/")) {
      return {
        valid: false,
        reason: "Provider web/embed/watch HTML routes are not playable streams",
      };
    }
  }

  return { valid: true, url: parsed };
}

/**
 * Normalizes a channel/guide logo URL safely; supports relative `/api/public/ls-image/...`
 * while rejecting private IPs, credentials, javascript: URIs, or non-HTTPS URLs.
 */
export function normalizeLiveTvImageUrl(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  let candidate = trimmed;
  if (trimmed.startsWith("/api/public/")) {
    candidate = `${LIVE_TV_API_ORIGIN}${trimmed}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return undefined;
  }

  if (parsed.protocol !== "https:") return undefined;
  if (parsed.username || parsed.password) return undefined;
  if (isPrivateOrDisallowedHost(parsed.hostname)) return undefined;

  return parsed.toString();
}

export function redactLiveTvUrlForLog(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl, LIVE_TV_API_ORIGIN);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return "[redacted-url]";
  }
}

export function isHlsManifestUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    const p = u.pathname.toLowerCase();
    return p.endsWith(".m3u8") || p.includes("/api/public/v2/proxy");
  } catch {
    return false;
  }
}

export function isDashManifestUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    const p = u.pathname.toLowerCase();
    return p.endsWith(".mpd");
  } catch {
    return false;
  }
}

export function buildLiveTvCatalogQuery(params: {
  version: "v1" | "v2";
  category?: string;
  lang?: string;
  tag?: string;
  q?: string;
}): string {
  const sp = new URLSearchParams();
  if (params.version === "v2") sp.set("version", "v2");
  if (params.category && params.category !== "all") sp.set("category", params.category);
  if (params.lang && params.lang !== "all") sp.set("lang", params.lang);
  if (params.tag && params.tag !== "all") sp.set("tag", params.tag);
  if (params.q && params.q.trim()) sp.set("q", params.q.trim());
  const str = sp.toString();
  return str ? `?${str}` : "";
}
