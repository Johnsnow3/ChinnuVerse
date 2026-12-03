import {
  signRelayPayload,
  validateUpstreamHttpsUrl,
} from "./stream-security";

function buildRelayRouteUrl(
  upstreamUrl: string,
  kind: "m" | "s",
  headers?: Record<string, string>
): string {
  const token = signRelayPayload({
    u: upstreamUrl,
    k: kind,
    h: headers,
  });
  return `/api/providers/streaming/hls?t=${encodeURIComponent(token)}`;
}

function isLikelyPlaylistUrl(absUrl: string): boolean {
  try {
    const pathname = new URL(absUrl).pathname.toLowerCase();
    return pathname.endsWith(".m3u8") || pathname.endsWith(".m3u");
  } catch {
    return false;
  }
}

/**
 * Rewrites M3U8 master and media playlists so all nested playlist URLs (`m`) and
 * segment/key/map URLs (`s`) traverse our HMAC-signed `/api/providers/streaming/hls` route
 * with strict SSRF validation and server-only header attachment.
 */
export function rewriteHlsManifest(params: {
  manifestText: string;
  baseUrl: string;
  headers?: Record<string, string>;
}): string {
  const { manifestText, baseUrl, headers } = params;
  const lines = manifestText.split(/\r?\n/);
  const output: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      output.push("");
      continue;
    }

    // Rewrite URI="..." attributes inside tags like #EXT-X-MEDIA, #EXT-X-KEY, #EXT-X-MAP, #EXT-X-I-FRAME-STREAM-INF
    if (line.startsWith("#")) {
      if (line.includes('URI="')) {
        const rewrittenTag = rawLine.replace(/URI="([^"]+)"/g, (_match, rawUri: string) => {
          try {
            const absUrl = new URL(rawUri, baseUrl).toString();
            const check = validateUpstreamHttpsUrl(absUrl);
            if (!check.valid || !check.url) return `URI="${rawUri}"`;
            const isPlaylist =
              line.startsWith("#EXT-X-MEDIA") ||
              line.startsWith("#EXT-X-I-FRAME-STREAM-INF") ||
              isLikelyPlaylistUrl(check.url.toString());
            const proxied = buildRelayRouteUrl(
              check.url.toString(),
              isPlaylist ? "m" : "s",
              headers
            );
            return `URI="${proxied}"`;
          } catch {
            return `URI="${rawUri}"`;
          }
        });
        output.push(rewrittenTag);
      } else {
        output.push(rawLine);
      }
      continue;
    }

    // Non-comment URI line: child variant .m3u8 playlist or media segment (.ts, .jpg, .js, .m4s, .aac)
    try {
      const absUrl = new URL(line, baseUrl).toString();
      const check = validateUpstreamHttpsUrl(absUrl);
      if (!check.valid || !check.url) {
        output.push(rawLine);
        continue;
      }
      const kind: "m" | "s" = isLikelyPlaylistUrl(check.url.toString()) ? "m" : "s";
      output.push(buildRelayRouteUrl(check.url.toString(), kind, headers));
    } catch {
      output.push(rawLine);
    }
  }

  return output.join("\n");
}
