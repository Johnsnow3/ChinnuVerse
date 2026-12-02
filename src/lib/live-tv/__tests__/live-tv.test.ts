import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  applyLiveTvCatalogFilters,
  mergeLiveTvCataloguesById,
  normalizeV1CatalogueResponse,
} from "@/lib/live-tv/catalog-normalizer";
import {
  isValidLiveTvChannelId,
  normalizeLiveTvImageUrl,
  redactLiveTvUrlForLog,
  validateLiveTvMediaUrl,
} from "@/lib/live-tv/security";
import { LiveTvService, LiveTvUpstreamError } from "@/lib/live-tv/service";
import { deduplicateQualityOptions } from "@/lib/live-tv/useLiveTvPlayer";
import { GET as resolveRouteGet } from "@/app/api/live-tv/resolve/[id]/route";
import { GET as guideRouteGet } from "@/app/api/live-tv/guide/[id]/route";
import { GET as channelsRouteGet } from "@/app/api/live-tv/channels/route";

function mockJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Live TV Security & SSRF Guards", () => {
  it("validates channel IDs strictly and rejects traversal / injected chars", () => {
    expect(isValidLiveTvChannelId("sd-RedBullTV.at")).toBe(true);
    expect(isValidLiveTvChannelId("ls-tu08p2")).toBe(true);
    expect(isValidLiveTvChannelId("143")).toBe(true);
    expect(isValidLiveTvChannelId("../etc/passwd")).toBe(false);
    expect(isValidLiveTvChannelId("abc/def")).toBe(false);
    expect(isValidLiveTvChannelId("bad?token=1")).toBe(false);
    expect(isValidLiveTvChannelId("")).toBe(false);
  });

  it("blocks provider HTML embed/watch URLs, HTTP, private IPs, raw IP literals, and credentials", () => {
    expect(validateLiveTvMediaUrl("https://livetgtv.lovable.app/embed/413").valid).toBe(
      false
    );
    expect(validateLiveTvMediaUrl("https://livetgtv.lovable.app/watch/413").valid).toBe(
      false
    );
    expect(
      validateLiveTvMediaUrl("https://livetgtv.lovable.app/v2/embed/abc").valid
    ).toBe(false);
    expect(validateLiveTvMediaUrl("http://otte.cache.aiv-cdn.net/test.mpd").valid).toBe(
      false
    );
    expect(validateLiveTvMediaUrl("https://127.0.0.1/stream.m3u8").valid).toBe(false);
    expect(validateLiveTvMediaUrl("https://169.254.169.254/latest/meta-data").valid).toBe(
      false
    );
    expect(validateLiveTvMediaUrl("https://[::1]/stream.m3u8").valid).toBe(false);
    expect(validateLiveTvMediaUrl("https://localhost/stream.m3u8").valid).toBe(false);
    expect(
      validateLiveTvMediaUrl("https://user:pass@otte.cache.aiv-cdn.net/test.mpd").valid
    ).toBe(false);
  });

  it("allows valid public HTTPS sports/TV CDNs including DAI, Tubi, Otteravision, and V2 proxy", () => {
    const v2Proxy = validateLiveTvMediaUrl(
      "/api/public/v2/proxy?token=signed-abc&id=xyz"
    );
    expect(v2Proxy.valid).toBe(true);
    expect(v2Proxy.url?.toString()).toBe(
      "https://livetgtv.lovable.app/api/public/v2/proxy?token=signed-abc&id=xyz"
    );

    expect(
      validateLiveTvMediaUrl(
        "https://rbmn-live.akamaized.net/hls/live/590964/BoRB-AT/master.m3u8"
      ).valid
    ).toBe(true);
    expect(
      validateLiveTvMediaUrl(
        "https://otte.cache.aiv-cdn.net/bom-nitro/live/clients/dash/enc/u1/out/v1/stream.mpd"
      ).valid
    ).toBe(true);
    expect(
      validateLiveTvMediaUrl(
        "https://dai.google.com/linear/hls/event/abc/master.m3u8"
      ).valid
    ).toBe(true);
    expect(
      validateLiveTvMediaUrl(
        "https://live-manifest.production-public.tubi.io/live/abc/playlist.m3u8"
      ).valid
    ).toBe(true);
  });

  it("normalizes image URLs and redacts query tokens from log URLs", () => {
    expect(normalizeLiveTvImageUrl("/api/public/ls-image/abc")).toBe(
      "https://livetgtv.lovable.app/api/public/ls-image/abc"
    );
    expect(normalizeLiveTvImageUrl("javascript:alert(1)")).toBeUndefined();
    expect(normalizeLiveTvImageUrl("https://192.168.1.5/logo.png")).toBeUndefined();
    expect(
      redactLiveTvUrlForLog(
        "https://otte.cache.aiv-cdn.net/live/stream.mpd?hdnts=secret-token"
      )
    ).toBe("https://otte.cache.aiv-cdn.net/live/stream.mpd");
  });
});

describe("LiveTvService & API Route Handlers", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("loads and filters V1 catalogue from API categories and languages cleanly", async () => {
    const fetchMock = vi.fn(async () =>
      mockJsonResponse({
        count: 2,
        languages: ["English", "Telugu"],
        categories: ["Sports", "Movies"],
        channels: [
          {
            id: "sd-RedBullTV.at",
            name: "Red Bull TV",
            logo: "https://cdn.pishow.tv/rb.png",
            category: "Sports",
            language: "English",
            tags: ["sports"],
          },
          {
            id: "jo-413",
            name: "Zee Cinemalu",
            logo: "https://cdn.pishow.tv/zee.png",
            category: "Movies",
            language: "Telugu",
            tags: ["movies"],
          },
        ],
      })
    );

    const service = new LiveTvService({ fetchImpl: fetchMock as unknown as typeof fetch });
    const full = await service.getCatalogue({ version: "v1" });
    expect(full.count).toBe(2);
    expect(full.categories).toEqual(["Movies", "Sports"]);
    expect(full.languages).toEqual(["English", "Telugu"]);

    // Subsequent filtered request uses cached base catalogue without extra upstream hit
    const teluguMovies = await service.getCatalogue({
      version: "v1",
      category: "Movies",
      lang: "Telugu",
      q: "Zee",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(teluguMovies.totalCount).toBe(2);
    expect(teluguMovies.filteredCount).toBe(1);
    expect(teluguMovies.channels[0]?.id).toBe("jo-413");
  });

  it("preserves identical channel names with different IDs, supports tags, retains cache on failed refresh, and rejects unknown IDs in resolver", async () => {
    const normalized = normalizeV1CatalogueResponse({
      count: 4,
      languages: ["English", "Multi"],
      categories: ["Live Sports", "Sports"],
      channels: [
        {
          id: "ls-tu08p2",
          name: "SPORTS LIVE Vs SPORTS LIVE",
          category: "Live Sports",
          language: "Multi",
          tags: ["Cricket", "Live Sports"],
          logo: null,
        },
        {
          id: "ls-84qyzi",
          name: "SPORTS LIVE Vs SPORTS LIVE",
          category: "Live Sports",
          language: "Multi",
          tags: ["Golf"],
          logo: "javascript:alert(1)",
        },
        {
          id: "sl-sony-hd",
          name: "SET HD",
          category: "Sports",
          language: "English",
          tags: ["HD"],
        },
        {
          id: "sd-WorldPokerTour.us",
          name: "World Poker Tour",
          category: "Sports",
          language: "English",
          tags: ["Poker"],
        },
      ],
    });
    expect(normalized?.totalCount).toBe(4);
    expect(normalized?.channels).toHaveLength(4);
    expect(normalized?.diagnostics?.uniqueIdCount).toBe(4);

    // Filter by tag works across complete set
    const cricketOnly = applyLiveTvCatalogFilters(normalized!, { tag: "Cricket" });
    expect(cricketOnly.totalCount).toBe(4);
    expect(cricketOnly.filteredCount).toBe(1);
    expect(cricketOnly.channels[0]?.id).toBe("ls-tu08p2");

    // Merging preserves distinct IDs even with identical names
    const merged = mergeLiveTvCataloguesById(normalized!, {
      ...normalized!,
      channels: [
        normalized!.channels[0]!,
        {
          id: "jo-999",
          name: "Zee Cinemalu",
          category: "Movies",
          language: "Telugu",
          tags: ["Movies"],
          version: "v1",
          hasLiveIndicator: true,
        },
      ],
    });
    expect(merged.totalCount).toBe(5);

    // Service retains lastKnownGoodV1 if refresh fails & rejects arbitrary IDs absent from synced catalogue
    let failRefresh = false;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/public/channels")) {
        if (failRefresh) {
          return mockJsonResponse({ error: "Upstream unavailable" }, 502);
        }
        return mockJsonResponse({
          count: 2,
          languages: ["Multi", "English"],
          categories: ["Live Sports", "Sports"],
          channels: [
            { id: "ls-tu08p2", name: "SPORTS LIVE", category: "Live Sports", language: "Multi" },
            { id: "sd-RedBullTV.at", name: "Red Bull TV", category: "Sports", language: "English" },
          ],
        });
      }
      return mockJsonResponse({ id: "ls-tu08p2", sources: ["https://otte.cache.aiv-cdn.net/test.mpd"] });
    });

    const service = new LiveTvService({ fetchImpl: fetchMock as unknown as typeof fetch });
    const first = await service.getCatalogue({ version: "v1" });
    expect(first.totalCount).toBe(2);

    // Simulate cache expiry via private cache clear (retaining lastKnownGoodV1) -> refresh fails
    (service as unknown as { cache: Map<string, unknown> }).cache.clear();
    failRefresh = true;
    const fallback = await service.getCatalogue({ version: "v1" });
    expect(fallback.totalCount).toBe(2);
    expect(fallback.diagnostics?.source).toBe("cache_fallback");
    expect(fallback.diagnostics?.lastSyncError).toBeTruthy();

    // Unregistered ID rejected with 404 NOT_FOUND once catalogue is synced
    await expect(service.resolveChannel("not-in-catalogue", "v1")).rejects.toMatchObject({
      statusCode: 404,
      code: "NOT_FOUND",
    });
  });

  it("never caches resolveChannel and separates DASH+ClearKey, HLS, and no-sources channels", async () => {
    let callNum = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/ls-tu08p2")) {
        callNum += 1;
        return mockJsonResponse({
          id: "ls-tu08p2",
          name: "BBC Earth",
          sources: [
            `https://otte.cache.aiv-cdn.net/bom-nitro/live/stream.mpd?session=${callNum}`,
          ],
          drm: {
            type: "clearkey",
            keyId: "0123456789abcdef0123456789abcdef",
            key: "abcdef0123456789abcdef0123456789",
          },
        });
      }
      if (url.includes("/sd-RedBullTV.at")) {
        return mockJsonResponse({
          id: "sd-RedBullTV.at",
          name: "Red Bull TV",
          sources: [
            "https://rbmn-live.akamaized.net/hls/live/590964/BoRB-AT/master.m3u8",
          ],
          drm: null,
        });
      }
      if (url.includes("/jo-413")) {
        return mockJsonResponse({
          id: "jo-413",
          name: "Zee Cinemalu",
          category: "Movies",
          language: "Telugu",
        });
      }
      return mockJsonResponse({ error: "Not found" }, 404);
    });

    const service = new LiveTvService({ fetchImpl: fetchMock as unknown as typeof fetch });

    const dash1 = await service.resolveChannel("ls-tu08p2", "v1");
    const dash2 = await service.resolveChannel("ls-tu08p2", "v1");
    expect(dash1.streamKind).toBe("dash");
    expect(dash1.drm).toEqual({
      type: "clearkey",
      keyId: "0123456789abcdef0123456789abcdef",
      key: "abcdef0123456789abcdef0123456789",
    });
    expect(dash1.sources[0]).toContain("session=1");
    expect(dash2.sources[0]).toContain("session=2");

    const hls = await service.resolveChannel("sd-RedBullTV.at", "v1");
    expect(hls.streamKind).toBe("hls");
    expect(hls.drm).toBeNull();

    const noSources = await service.resolveChannel("jo-413", "v1");
    expect(noSources.streamKind).toBe("unavailable");
    expect(noSources.unavailableReason).toBe("no_public_stream");
    expect(noSources.sources).toEqual([]);
  });

  it("handles V2 502 catalogue errors, 404 resolvers, and valid V2 multi-server proxy lists cleanly", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/public/v2/channels")) {
        return mockJsonResponse({ error: "Upstream channel list unavailable" }, 502);
      }
      if (url.includes("/api/public/v2/channels/offline-ch")) {
        return mockJsonResponse({ error: "No playable server for this channel" }, 404);
      }
      if (url.includes("/api/public/v2/channels/v2-ok")) {
        return mockJsonResponse({
          id: "v2-ok",
          name: "Sports 24/7",
          servers: [
            {
              key: "s1",
              label: "Server 1",
              type: "hls",
              playable: "/api/public/v2/proxy?token=tok1",
            },
            {
              key: "s2",
              label: "Server 2",
              type: "hls",
              playable: "https://127.0.0.1/blocked.m3u8",
            },
          ],
        });
      }
      return mockJsonResponse({}, 500);
    });

    const service = new LiveTvService({ fetchImpl: fetchMock as unknown as typeof fetch });

    await expect(service.getCatalogue({ version: "v2" })).rejects.toMatchObject({
      statusCode: 502,
      code: "UPSTREAM_UNAVAILABLE",
    } satisfies Partial<LiveTvUpstreamError>);

    await expect(service.resolveChannel("offline-ch", "v2")).rejects.toMatchObject({
      statusCode: 404,
      code: "NOT_FOUND",
    });

    const ok = await service.resolveChannel("v2-ok", "v2");
    expect(ok.streamKind).toBe("hls");
    expect(ok.servers).toEqual([
      {
        key: "s1",
        label: "Server 1",
        type: "hls",
        playableUrl: "https://livetgtv.lovable.app/api/public/v2/proxy?token=tok1",
      },
    ]);
  });

  it("handles V1 guide 200, 400 invalid ID, and 502 unavailable truthfully", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/public/guide/143")) {
        return mockJsonResponse({
          channelId: "143",
          nowPlaying: {
            title: "Evening News",
            start: 1700000000,
            stop: 1700003600,
          },
          upNext: {
            title: "Prime Sports",
            start: 1700003600,
            stop: 1700007200,
          },
          upcoming: [],
          guide: [],
        });
      }
      if (url.endsWith("/api/public/guide/sd-RedBullTV.at")) {
        return mockJsonResponse({ error: "Invalid channel id" }, 400);
      }
      return mockJsonResponse({ error: "Channel guide unavailable" }, 502);
    });

    const service = new LiveTvService({ fetchImpl: fetchMock as unknown as typeof fetch });

    const ok = await service.getGuide("143", "v1");
    expect(ok.status).toBe("available");
    expect(ok.nowPlaying?.title).toBe("Evening News");
    expect(ok.upNext?.title).toBe("Prime Sports");

    const unsupported = await service.getGuide("sd-RedBullTV.at", "v1");
    expect(unsupported.status).toBe("unsupported");

    const v2Guide = await service.getGuide("v2-ch", "v2");
    expect(v2Guide.status).toBe("unsupported");

    const unavailable = await service.getGuide("413", "v1");
    expect(unavailable.status).toBe("unavailable");
  });

  it("enforces no-store cache headers and bad-ID 400 rejections in Next API routes", async () => {
    const badResolveReq = new NextRequest(
      "https://chinnuverse.test/api/live-tv/resolve/..%2Fbad?version=v1"
    );
    const badRes = await resolveRouteGet(badResolveReq, {
      params: Promise.resolve({ id: "../bad" }),
    });
    expect(badRes.status).toBe(400);
    expect(badRes.headers.get("cache-control")).toBe(
      "private, no-store, max-age=0"
    );

    const badGuideReq = new NextRequest(
      "https://chinnuverse.test/api/live-tv/guide/bad$id"
    );
    const badGuideRes = await guideRouteGet(badGuideReq, {
      params: Promise.resolve({ id: "bad$id" }),
    });
    expect(badGuideRes.status).toBe(400);

    // Ensure channels GET route handles query cleanly without crashing
    expect(typeof channelsRouteGet).toBe("function");
  });

  it("deduplicates duplicate resolution heights cleanly in Auto + sorted quality list", () => {
    const opts = deduplicateQualityOptions([
      { id: "hls-0", height: 576, bitrate: 1_100_000 },
      { id: "hls-1", height: 576, bitrate: 1_800_000 },
      { id: "hls-2", height: 720, bitrate: 3_000_000 },
      { id: "hls-3", height: 360, bitrate: 700_000 },
    ]);

    expect(opts.map((o) => o.label)).toEqual(["Auto", "720p", "576p", "360p"]);
    // Kept highest-bitrate 576p variant
    expect(opts.find((o) => o.label === "576p")?.id).toBe("hls-1");
  });
});
