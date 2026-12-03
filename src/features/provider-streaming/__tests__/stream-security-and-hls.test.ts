import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resetServerEnvCacheForTest } from "@/lib/env";
import { rewriteHlsManifest } from "../server/hls-rewriter";
import {
  resetEphemeralRelayKeyForTest,
  signRelayPayload,
  validateUpstreamHttpsUrl,
  verifyRelayToken,
} from "../server/stream-security";

describe("Streaming HLS Security, SSRF Guard & Manifest Rewriter", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      STREAM_RELAY_SECRET: "unit-test-hmac-secret-key",
    };
    resetServerEnvCacheForTest();
    resetEphemeralRelayKeyForTest();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    resetServerEnvCacheForTest();
    resetEphemeralRelayKeyForTest();
  });

  it("blocks private IPs, localhost, non-HTTPS protocols, and embedded credentials", () => {
    const disallowed = [
      "http://net52.cc/video.m3u8",
      "https://127.0.0.1/secret.m3u8",
      "https://169.254.169.254/latest/meta-data",
      "https://192.168.1.50/stream.m3u8",
      "https://10.0.0.1/stream.m3u8",
      "https://localhost/stream.m3u8",
      "https://user:pass@net52.cc/stream.m3u8",
      "https://internal.service.local/stream.m3u8",
    ];
    for (const url of disallowed) {
      expect(validateUpstreamHttpsUrl(url).valid).toBe(false);
    }

    expect(
      validateUpstreamHttpsUrl("https://net52.cc/mobile/hls/82647423.m3u8").valid
    ).toBe(true);
  });

  it("signs, verifies, and rejects tampered or expired relay tokens", () => {
    const token = signRelayPayload({
      u: "https://net52.cc/mobile/hls/82647423.m3u8",
      k: "m",
      h: { Referer: "https://net52.cc/home", Origin: "https://net52.cc" },
    });

    const verified = verifyRelayToken(token, ["m"]);
    expect(verified.valid).toBe(true);
    if (verified.valid) {
      expect(verified.payload.u).toBe(
        "https://net52.cc/mobile/hls/82647423.m3u8"
      );
      expect(verified.payload.h?.Referer).toBe("https://net52.cc/home");
    }

    // Reject kind mismatch
    expect(verifyRelayToken(token, ["v"]).valid).toBe(false);

    // Reject signature tampering
    const tampered = `${token.slice(0, -3)}xxx`;
    expect(verifyRelayToken(tampered, ["m"]).valid).toBe(false);

    // Reject expired tokens
    const expiredToken = signRelayPayload(
      { u: "https://net52.cc/mobile/hls/82647423.m3u8", k: "m" },
      -10
    );
    expect(verifyRelayToken(expiredToken, ["m"]).valid).toBe(false);
  });

  it("rewrites master audio URIs, variant playlists, and disguised .jpg/.js segments through signed HLS routes", () => {
    const master = [
      "#EXTM3U",
      "#EXT-X-VERSION:3",
      '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aac",LANGUAGE="eng",NAME="1. English",URI="https://makhi4.top/a/0/0.m3u8"',
      "#EXT-X-STREAM-INF:BANDWIDTH=600000,AUDIO=\"aac\",RESOLUTION=1280x720",
      "https://s0022.freecdn4.top/720p/720p.m3u8",
    ].join("\n");

    const rewrittenMaster = rewriteHlsManifest({
      manifestText: master,
      baseUrl: "https://net52.cc/mobile/hls/1.m3u8",
      headers: { Referer: "https://net52.cc/home" },
    });

    expect(rewrittenMaster).not.toContain("https://makhi4.top");
    expect(rewrittenMaster).not.toContain("https://s0022.freecdn4.top");
    expect(rewrittenMaster).toContain('URI="/api/providers/streaming/hls?t=');
    expect(rewrittenMaster).toContain("\n/api/providers/streaming/hls?t=");

    const mediaPlaylist = [
      "#EXTM3U",
      "#EXTINF:8.333,",
      "2560_000.jpg",
      "#EXTINF:5.013,",
      "1237_000.js",
    ].join("\n");

    const rewrittenMedia = rewriteHlsManifest({
      manifestText: mediaPlaylist,
      baseUrl: "https://s0022.freecdn4.top/files/220/720p/720p.m3u8",
      headers: { Referer: "https://net52.cc/home" },
    });

    const tokens = [...rewrittenMedia.matchAll(/hls\?t=([^\s"]+)/g)].map((m) =>
      decodeURIComponent(m[1]!)
    );
    expect(tokens).toHaveLength(2);
    const seg0 = verifyRelayToken(tokens[0]!, ["s"]);
    const seg1 = verifyRelayToken(tokens[1]!, ["s"]);
    expect(seg0.valid).toBe(true);
    expect(seg1.valid).toBe(true);
    if (seg0.valid && seg1.valid) {
      expect(seg0.payload.u).toBe(
        "https://s0022.freecdn4.top/files/220/720p/2560_000.jpg"
      );
      expect(seg1.payload.u).toBe(
        "https://s0022.freecdn4.top/files/220/720p/1237_000.js"
      );
    }
  });
});
