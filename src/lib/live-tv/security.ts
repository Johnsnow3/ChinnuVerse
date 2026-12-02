/**
 * Strict SSRF guard, host allowlist, ID validation, and log sanitization for Live TV.
 * Never allows arbitrary user-supplied URLs or provider HTML/embed/watch URLs.
 */

export const LIVE_TV_API_ORIGIN = "https://livetgtv.lovable.app";

const ALLOWED_EXACT_LIVE_HOSTS = new Set([
  "livetgtv.lovable.app",
  "cdn.pishow.tv",
  "cdn2.in",
  "guaranteenews.in",
  "server.zillarbarta.com",
  "stream1.antenaplay.ro",
  "www.rtmpcdn.com",
  "rtmpcdn.com",
]);

const ALLOWED_LIVE_HOST_SUFFIXES = [
  ".aiv-cdn.net",
  ".akamaized.net",
  ".akamaihd.net",
  ".jio.com",
  ".wurl.com",
  ".cloudfront.net",
  ".amazonaws.com",
  ".fastly-edge.com",
  ".fastly.net",
  ".redbull.com",
  ".vgcdn.net",
  ".intoday.in",
  ".wiseplayout.com",
  ".cdn2.in",
  ".wmncdn.net",
  ".livebox.co.in",
  ".tangotv.in",
  ".smartplaytv.in",
  ".ottlive.co.in",
  ".amagi.tv",
  ".vidgyor.com",
  ".yuppcdn.net",
  ".tulix.tv",
  ".mux.com",
] as const;

export const LIVE_TV_CSP_CONNECT_SOURCES = [
  LIVE_TV_API_ORIGIN,
  "https://*.aiv-cdn.net",
  "https://*.akamaized.net",
  "https://*.akamaihd.net",
  "https://*.jio.com",
  "https://*.wurl.com",
  "https://*.cloudfront.net",
  "https://*.amazonaws.com",
  "https://*.fastly-edge.com",
  "https://*.fastly.net",
  "https://*.redbull.com",
  "https://*.vgcdn.net",
  "https://*.intoday.in",
  "https://*.wiseplayout.com",
  "https://*.cdn2.in",
  "https://*.wmncdn.net",
  "https://*.livebox.co.in",
  "https://*.tangotv.in",
  "https://*.smartplaytv.in",
  "https://*.ottlive.co.in",
  "https://*.amagi.tv",
  "https://*.vidgyor.com",
  "https://*.yuppcdn.net",
  "https://*.tulix.tv",
  "https://*.mux.com",
  "https://cdn.pishow.tv",
  "https://cdn2.in",
  "https://guaranteenews.in",
  "https://server.zillarbarta.com",
  "https://stream1.antenaplay.ro",
  "https://www.rtmpcdn.com",
  "https://rtmpcdn.com",
] as const;

const PRIVATE_IPV4_PATTERNS = [
  /^127\./,
  /^10\./,
  /^0\./,
  /^169\.254\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
];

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
  if (
    host === "localhost" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }
  return PRIVATE_IPV4_PATTERNS.some((re) => re.test(host));
}

export function isAllowedLiveTvStreamHost(hostname: string): boolean {
  const host = hostname.toLowerCase().trim();
  if (isPrivateOrDisallowedHost(host)) return false;
  if (ALLOWED_EXACT_LIVE_HOSTS.has(host)) return true;
  return ALLOWED_LIVE_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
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
  q?: string;
}): string {
  const sp = new URLSearchParams();
  if (params.version === "v2") sp.set("version", "v2");
  if (params.category && params.category !== "all") sp.set("category", params.category);
  if (params.lang && params.lang !== "all") sp.set("lang", params.lang);
  if (params.q && params.q.trim()) sp.set("q", params.q.trim());
  const str = sp.toString();
  return str ? `?${str}` : "";
}
