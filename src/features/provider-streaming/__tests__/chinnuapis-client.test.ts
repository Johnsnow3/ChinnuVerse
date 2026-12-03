import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetServerEnvCacheForTest } from "@/lib/env";
import {
  ChinnuApisError,
  buildChinnuApisOperationUrl,
  getStreamingProviderCatalog,
  getStreamingProviderInfo,
  getStreamingTitleMeta,
  resetChinnuApisCacheForTest,
  resolveStreamingSources,
} from "../server/chinnuapis-client";
import { resolveAllowedProviderId } from "../server/registry";

function makeProviderJson(overrides: Record<string, unknown> = {}) {
  return {
    success: true,
    service: "ChinnuApis",
    timestamp: new Date().toISOString(),
    provider: {
      id: "netflixMirror",
      name: "NetflixMirror",
      version: "2.11",
      category: "global",
      enabled: true,
      adult: false,
      modules: ["catalog", "posts", "meta", "stream", "episodes"],
      capabilities: {
        catalog: true,
        genres: true,
        posts: true,
        search: true,
        meta: true,
        episodes: true,
        stream: true,
        settings: false,
        settingsAction: false,
        dynamicCatalog: false,
        requiresWebView: "none",
        supportsDrmMetadata: false,
      },
      status: "untested",
      lastTestedAt: null,
      limitations: [],
      ...overrides,
    },
  };
}

describe("ChinnuApis Streaming Client & Registry", () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      CHINNUAPIS_BASE_URL: "https://chinnuapis.up.railway.app",
      CHINNUAPIS_API_KEY: "super-secret-chinnuapis-key-999",
    };
    resetServerEnvCacheForTest();
    resetChinnuApisCacheForTest();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    global.fetch = originalFetch;
    resetServerEnvCacheForTest();
    resetChinnuApisCacheForTest();
    vi.restoreAllMocks();
  });

  it("allows only the 3 registered providers with exact canonical IDs", () => {
    expect(resolveAllowedProviderId("NetflixMirror")).toBe("NetflixMirror");
    expect(resolveAllowedProviderId("netflixmirror")).toBe("NetflixMirror");
    expect(resolveAllowedProviderId("DisneyMirror")).toBe("DisneyMirror");
    expect(resolveAllowedProviderId("PrimeMirror")).toBe("PrimeMirror");
    expect(resolveAllowedProviderId("unknownProvider")).toBeNull();
    expect(resolveAllowedProviderId("../evil")).toBeNull();
  });

  it("encodes nested provider links once without double-encoding", () => {
    const rawLink = "82647423||Spider-Man%3A%20Brand%20New%20Day";
    const built = buildChinnuApisOperationUrl("NetflixMirror", "meta", {
      link: rawLink,
    });
    expect(built.pathname).toBe("/api/v1/providers/NetflixMirror/meta");
    expect(built.searchParams.get("link")).toBe(rawLink);
    // Double-encoding would produce %25253A instead of single URLSearchParams encoding (%253A)
    expect(built.toString()).not.toContain("%25253A");
  });

  it("attaches X-API-Key header server-side and scrubs secrets on 401/500 failures", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: false,
          error: {
            code: "UNAUTHORIZED",
            message: "Invalid key super-secret-chinnuapis-key-999",
            statusCode: 401,
          },
        }),
        { status: 401, headers: { "Content-Type": "application/json" } }
      )
    );
    global.fetch = fetchMock as typeof fetch;

    await expect(getStreamingProviderInfo("NetflixMirror")).rejects.toMatchObject({
      code: "UNAUTHORIZED",
      statusCode: 401,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const callHeaders = fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(callHeaders["X-API-Key"]).toBe("super-secret-chinnuapis-key-999");

    try {
      await getStreamingProviderInfo("NetflixMirror");
    } catch (e) {
      expect(e instanceof ChinnuApisError).toBe(true);
      expect((e as Error).message).not.toContain("super-secret-chinnuapis-key-999");
    }
  });

  it("works when API key is omitted if upstream permits public access", async () => {
    delete process.env.CHINNUAPIS_API_KEY;
    resetServerEnvCacheForTest();

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(makeProviderJson()), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    global.fetch = fetchMock as typeof fetch;

    const info = await getStreamingProviderInfo("NetflixMirror");
    expect(info.name).toBe("NetflixMirror");
    const callHeaders = fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(callHeaders["X-API-Key"]).toBeUndefined();
  });

  it("enforces disabled providers and unsupported capabilities without blindly calling upstream", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify(makeProviderJson({ enabled: false })), {
          status: 200,
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify(
            makeProviderJson({
              capabilities: {
                catalog: false,
                genres: false,
                posts: false,
                search: false,
                meta: true,
                episodes: false,
                stream: false,
              },
            })
          ),
          { status: 200 }
        )
      );
    global.fetch = fetchMock as typeof fetch;

    await expect(getStreamingProviderInfo("DisneyMirror")).rejects.toMatchObject({
      code: "PROVIDER_DISABLED",
      statusCode: 503,
    });

    await expect(getStreamingProviderCatalog("PrimeMirror")).rejects.toMatchObject({
      code: "UNSUPPORTED_CAPABILITY",
      statusCode: 501,
    });
    // Provider info fetched once; catalog upstream endpoint never called when capability=false
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("rejects malformed upstream payloads cleanly and retries transient 429 rate limits", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify(makeProviderJson()), { status: 200 })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: false, error: { code: "RATE_LIMITED" } }), {
          status: 429,
          headers: { "Retry-After": "0.05" },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: [{ title: "Only on Netflix", filter: "Only on Netflix" }],
          }),
          { status: 200 }
        )
      );
    global.fetch = fetchMock as typeof fetch;

    const shelves = await getStreamingProviderCatalog("NetflixMirror");
    expect(shelves).toHaveLength(1);
    expect(shelves[0]?.title).toBe("Only on Netflix");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("wraps stream links and subtitles inside HMAC-signed relative URLs without leaking upstream headers or API keys", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify(makeProviderJson()), { status: 200 })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: [
              {
                server: "Netflix Low HD",
                link: "https://net52.cc/mobile/hls/82647423.m3u8?in=token",
                type: "m3u8",
                quality: "480",
                headers: {
                  Referer: "https://net52.cc/home",
                  Origin: "https://net52.cc",
                  "User-Agent": "CustomUA/1.0",
                },
                subtitles: [
                  {
                    title: "English [CC]",
                    language: "English",
                    type: "application/x-subrip",
                    uri: "https://subscdn.top/files/123-en.srt",
                  },
                ],
              },
            ],
          }),
          { status: 200 }
        )
      );
    global.fetch = fetchMock as typeof fetch;

    const servers = await resolveStreamingSources({
      provider: "NetflixMirror",
      link: "82647423||Spider-Man",
      type: "series",
    });

    expect(servers).toHaveLength(1);
    expect(servers[0]?.playbackUrl).toMatch(/^\/api\/providers\/streaming\/hls\?t=/);
    expect(servers[0]?.subtitles[0]?.vttBaseUrl).toMatch(
      /^\/api\/providers\/streaming\/subtitle\?t=/
    );

    const serialized = JSON.stringify(servers);
    expect(serialized).not.toContain("super-secret-chinnuapis-key-999");
    expect(serialized).not.toContain("CustomUA/1.0");
  });

  it("propagates AbortSignal cancellation immediately", async () => {
    const ac = new AbortController();
    ac.abort();
    await expect(
      getStreamingTitleMeta({
        provider: "PrimeMirror",
        link: "abc",
        signal: ac.signal,
      })
    ).rejects.toMatchObject({ code: "ABORTED" });
  });
});
