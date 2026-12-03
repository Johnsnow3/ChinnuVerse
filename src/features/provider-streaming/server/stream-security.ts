import crypto from "node:crypto";
import { getServerEnv } from "@/lib/env";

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
const VALID_PUBLIC_DNS_HOST_RE =
  /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;

const ALLOWED_RELAY_HEADER_KEYS = new Set([
  "referer",
  "origin",
  "user-agent",
  "accept",
]);

const globalKeyHolder = globalThis as typeof globalThis & {
  __cvStreamingRelaySecret?: string;
};

function getHmacSecret(): string {
  const env = getServerEnv();
  const explicit =
    env.STREAM_RELAY_SECRET.trim() ||
    env.SUPABASE_SERVICE_ROLE_KEY.trim() ||
    env.CHINNUAPIS_API_KEY.trim();
  if (explicit) return explicit;
  if (!globalKeyHolder.__cvStreamingRelaySecret) {
    globalKeyHolder.__cvStreamingRelaySecret = crypto
      .randomBytes(32)
      .toString("hex");
  }
  return globalKeyHolder.__cvStreamingRelaySecret;
}

export function isDisallowedStreamingHost(hostname: string): boolean {
  const host = hostname.toLowerCase().trim();
  if (!host) return true;
  if (host.startsWith("[") || host.endsWith("]")) return true;
  if (
    host === "localhost" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".localhost")
  ) {
    return true;
  }
  if (RAW_IPV4_RE.test(host)) return true;
  if (PRIVATE_IPV4_PATTERNS.some((re) => re.test(host))) return true;
  return !VALID_PUBLIC_DNS_HOST_RE.test(host);
}

export function validateUpstreamHttpsUrl(rawUrl: string): {
  valid: boolean;
  url?: URL;
  reason?: string;
} {
  if (!rawUrl || typeof rawUrl !== "string") {
    return { valid: false, reason: "Empty upstream URL" };
  }
  if (rawUrl.length > 4096) {
    return { valid: false, reason: "Upstream URL exceeds max length" };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { valid: false, reason: "Malformed upstream URL" };
  }

  if (parsed.protocol !== "https:") {
    return { valid: false, reason: "Only HTTPS upstream URLs are permitted" };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, reason: "Embedded credentials are forbidden" };
  }
  if (isDisallowedStreamingHost(parsed.hostname)) {
    return {
      valid: false,
      reason: `Private or non-public upstream host rejected: ${parsed.hostname}`,
    };
  }
  return { valid: true, url: parsed };
}

export function sanitizeRelayHeaders(
  rawHeaders?: Record<string, string> | null
): Record<string, string> {
  const cleaned: Record<string, string> = {};
  if (!rawHeaders) return cleaned;

  for (const [k, v] of Object.entries(rawHeaders)) {
    const lower = k.toLowerCase().trim();
    if (!ALLOWED_RELAY_HEADER_KEYS.has(lower)) continue;
    if (typeof v !== "string") continue;
    const safeVal = v.replace(/[\r\n\0]/g, "").trim().slice(0, 512);
    if (!safeVal) continue;
    // Map to clean canonical casing for upstream fetches
    if (lower === "user-agent") cleaned["User-Agent"] = safeVal;
    else if (lower === "referer") cleaned.Referer = safeVal;
    else if (lower === "origin") cleaned.Origin = safeVal;
    else if (lower === "accept") cleaned.Accept = safeVal;
  }
  return cleaned;
}

export interface SignedStreamRelayPayload {
  /** Target upstream URL */
  u: string;
  /** Kind: manifest | segment | subtitle */
  k: "m" | "s" | "v";
  /** Expiration unix seconds */
  exp: number;
  /** Sanitized upstream headers required by stream host */
  h?: Record<string, string>;
}

const DEFAULT_TOKEN_TTL_SECONDS = 3 * 60 * 60; // 3 hours

export function signRelayPayload(
  payload: Omit<SignedStreamRelayPayload, "exp">,
  ttlSeconds = DEFAULT_TOKEN_TTL_SECONDS
): string {
  const check = validateUpstreamHttpsUrl(payload.u);
  if (!check.valid) {
    throw new Error(check.reason || "Cannot sign invalid upstream URL");
  }

  const full: SignedStreamRelayPayload = {
    u: check.url!.toString(),
    k: payload.k,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    ...(payload.h && Object.keys(payload.h).length > 0 ? { h: payload.h } : {}),
  };

  const encoded = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getHmacSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyRelayToken(
  token: string,
  expectedKinds?: Array<SignedStreamRelayPayload["k"]>
): { valid: true; payload: SignedStreamRelayPayload } | { valid: false; reason: string } {
  if (!token || typeof token !== "string" || token.length > 8192) {
    return { valid: false, reason: "Missing or malformed relay token" };
  }
  const dotIdx = token.lastIndexOf(".");
  if (dotIdx <= 0) {
    return { valid: false, reason: "Invalid token structure" };
  }

  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac("sha256", getHmacSecret())
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expectedSig, "utf8");
  if (
    sigBuf.length !== expBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expBuf)
  ) {
    return { valid: false, reason: "Relay token signature mismatch" };
  }

  let parsed: SignedStreamRelayPayload;
  try {
    parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as SignedStreamRelayPayload;
  } catch {
    return { valid: false, reason: "Corrupted relay token payload" };
  }

  if (
    !parsed ||
    typeof parsed.u !== "string" ||
    typeof parsed.exp !== "number" ||
    !["m", "s", "v"].includes(parsed.k)
  ) {
    return { valid: false, reason: "Incomplete relay token fields" };
  }

  if (expectedKinds && !expectedKinds.includes(parsed.k)) {
    return { valid: false, reason: "Relay token kind mismatch" };
  }

  if (parsed.exp < Math.floor(Date.now() / 1000)) {
    return { valid: false, reason: "Stream relay token expired" };
  }

  const urlCheck = validateUpstreamHttpsUrl(parsed.u);
  if (!urlCheck.valid || !urlCheck.url) {
    return { valid: false, reason: urlCheck.reason || "Invalid target URL" };
  }

  return {
    valid: true,
    payload: {
      u: urlCheck.url.toString(),
      k: parsed.k,
      exp: parsed.exp,
      h: sanitizeRelayHeaders(parsed.h),
    },
  };
}

export function resetEphemeralRelayKeyForTest(): void {
  delete globalKeyHolder.__cvStreamingRelaySecret;
}
