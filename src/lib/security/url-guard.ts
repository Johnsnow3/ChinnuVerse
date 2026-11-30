/**
 * Strict SSRF guard & token redactor for upstream media/subtitle URLs.
 * Never allow arbitrary user-supplied URLs to be fetched server-side.
 */

const ALLOWED_EXACT_HOSTS = new Set([
  "proxy.cinemind.name.ng",
  "proxy.fastdevelopers.in",
  "h5.aoneroom.com",
]);

const ALLOWED_HOST_SUFFIXES = [
  ".hakunaymatata.com",
  ".aoneroom.com",
];

const PRIVATE_IPV4_PATTERNS = [
  /^127\./,
  /^10\./,
  /^0\./,
  /^169\.254\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
];

const SENSITIVE_QUERY_KEYS = new Set([
  "sign",
  "policy",
  "signature",
  "key-pair-id",
  "token",
  "auth",
  "cookie",
]);

export function isAllowedMediaHost(hostname: string): boolean {
  const host = hostname.toLowerCase().trim();
  if (!host) return false;
  if (host === "localhost" || host === "::1" || host.endsWith(".local")) {
    return false;
  }
  if (PRIVATE_IPV4_PATTERNS.some((re) => re.test(host))) {
    return false;
  }
  if (ALLOWED_EXACT_HOSTS.has(host)) return true;
  return ALLOWED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

export interface ValidatedMediaUrl {
  valid: boolean;
  url?: URL;
  reason?: string;
}

/**
 * Validates that an upstream media/subtitle URL is HTTPS, has no embedded credentials,
 * targets an allowlisted host, and if wrapped in a relay `url=` param, recursively validates the target too.
 */
export function validateAllowedMediaUrl(rawUrl: string): ValidatedMediaUrl {
  if (!rawUrl || typeof rawUrl !== "string") {
    return { valid: false, reason: "Empty URL" };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { valid: false, reason: "Malformed URL" };
  }

  if (parsed.protocol !== "https:") {
    return { valid: false, reason: "Only HTTPS media URLs are permitted" };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, reason: "Embedded credentials are forbidden" };
  }

  if (!isAllowedMediaHost(parsed.hostname)) {
    return { valid: false, reason: `Host not allowlisted: ${parsed.hostname}` };
  }

  // If this is a relay proxy URL wrapping a nested `url=` parameter, validate inner target too.
  const nestedTarget = parsed.searchParams.get("url");
  if (nestedTarget) {
    const innerResult = validateAllowedMediaUrl(nestedTarget);
    if (!innerResult.valid) {
      return {
        valid: false,
        reason: `Nested proxy target rejected (${innerResult.reason})`,
      };
    }
  }

  return { valid: true, url: parsed };
}

/**
 * Strips signed query parameters and sensitive tokens before writing URLs to logs.
 */
export function redactUrlForLog(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
        parsed.searchParams.set(key, "REDACTED");
      } else if (key.toLowerCase() === "url") {
        const inner = parsed.searchParams.get(key);
        if (inner) {
          parsed.searchParams.set(key, redactUrlForLog(inner));
        }
      }
    }
    return parsed.toString();
  } catch {
    return "[unparseable-url]";
  }
}

/**
 * Scrubs common signed query strings or bearer tokens from arbitrary error messages.
 */
export function sanitizeErrorMessage(message: string): string {
  return message
    .replace(/(sign|Policy|Signature|Key-Pair-Id|token|key)=([^&\s]+)/gi, "$1=REDACTED")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer REDACTED")
    .slice(0, 300);
}

/**
 * Returns only origin + pathname (zero query strings or signed tokens) for safe diagnostics.
 */
export function redactEndpointLabel(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return "[invalid-endpoint]";
  }
}
