import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../downloads/prepare/route";
import * as serviceMod from "@/lib/providers/service";
import * as authMod from "@/lib/admin/auth";
import type { MediaResolutionBundle, TitleDetails } from "@/types/media";

const MOCK_DETAILS: TitleDetails = {
  id: "jsmoviebox:5390197429792821032",
  provider: "jsmoviebox",
  providerId: "5390197429792821032",
  subjectId: "5390197429792821032",
  detailPath: "titanic-m7a9yt0abq6",
  title: "Titanic",
  year: 1997,
  genres: ["Drama"],
  mediaType: "movie",
  hasResource: true,
  cast: [],
  seasons: [],
  keywords: [],
  isForbidden: false,
};

const MOCK_BUNDLE: MediaResolutionBundle = {
  provider: "jsmoviebox",
  subjectId: "5390197429792821032",
  detailPath: "titanic-m7a9yt0abq6",
  season: 0,
  episode: 0,
  hasResource: true,
  limited: false,
  streams: [],
  downloads: [
    {
      id: "480",
      label: "480p",
      quality: 480,
      format: "MP4",
      codec: "h264",
      sizeBytes: 874_797_261,
      url: "https://proxy.fastdevelopers.in/api/proxy-download?url=https%3A%2F%2Fbcdnw.hakunaymatata.com%2Fresource%2Fvid.mp4%3Fsign%3Dtok&name=Movie&quality=480p",
      vipLocked: false,
      isAvailable: true,
    },
  ],
  captions: [],
};

describe("POST /api/downloads/prepare", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects malformed payloads with HTTP 400", async () => {
    const res = await POST(
      new NextRequest("http://localhost:3000/api/downloads/prepare", {
        method: "POST",
        body: JSON.stringify({ subjectId: "" }),
      })
    );
    expect(res.status).toBe(400);
  });

  it("returns 404 when requested quality (e.g. vipLocked 1080p) is not unlocked/available", async () => {
    vi.spyOn(serviceMod, "getMovieProviderService").mockReturnValue({
      getDetails: vi.fn().mockResolvedValue(MOCK_DETAILS),
      getMediaBundle: vi.fn().mockResolvedValue({ ...MOCK_BUNDLE, fallbackUsed: false }),
    } as unknown as serviceMod.MovieProviderService);

    const res = await POST(
      new NextRequest("http://localhost:3000/api/downloads/prepare", {
        method: "POST",
        body: JSON.stringify({
          provider: "moviebox",
          subjectId: "5390197429792821032",
          detailPath: "titanic-m7a9yt0abq6",
          season: 0,
          episode: 0,
          quality: 1080,
        }),
      })
    );
    expect(res.status).toBe(404);
  });

  it("rejects forbidden titles with HTTP 403", async () => {
    vi.spyOn(serviceMod, "getMovieProviderService").mockReturnValue({
      getDetails: vi
        .fn()
        .mockResolvedValue({ ...MOCK_DETAILS, isForbidden: true }),
      getMediaBundle: vi.fn().mockResolvedValue({ ...MOCK_BUNDLE, fallbackUsed: false }),
    } as unknown as serviceMod.MovieProviderService);

    const res = await POST(
      new NextRequest("http://localhost:3000/api/downloads/prepare", {
        method: "POST",
        body: JSON.stringify({
          provider: "moviebox",
          subjectId: "5390197429792821032",
          detailPath: "titanic-m7a9yt0abq6",
          quality: 480,
        }),
      })
    );
    expect(res.status).toBe(403);
  });

  it("authorizes unlocked variants and injects sanitized filename into relay URL", async () => {
    vi.spyOn(serviceMod, "getMovieProviderService").mockReturnValue({
      getDetails: vi.fn().mockResolvedValue(MOCK_DETAILS),
      getMediaBundle: vi.fn().mockResolvedValue({ ...MOCK_BUNDLE, fallbackUsed: false }),
    } as unknown as serviceMod.MovieProviderService);

    const res = await POST(
      new NextRequest("http://localhost:3000/api/downloads/prepare", {
        method: "POST",
        body: JSON.stringify({
          provider: "moviebox",
          subjectId: "5390197429792821032",
          detailPath: "titanic-m7a9yt0abq6",
          quality: 480,
        }),
      })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.authorized).toBe(true);
    expect(body.filename).toBe("Titanic_1997_480p.mp4");
    expect(body.deliveryUrl).toContain("name=Titanic_1997_480p");
  });

  it("enforces JSMovieBox-only preparation, strips provider diagnostics for non-admins, and exposes them to admins", async () => {
    const encodedSignedInner = "https%3A%2F%2Fbcdnw.hakunaymatata.com%2Fresource%2Fvid.mp4%3Fsign%3DAbC%2B123%3D%3D%26t%3D1796060558";
    const jsBundle: MediaResolutionBundle = {
      ...MOCK_BUNDLE,
      provider: "jsmoviebox",
      downloads: [
        {
          ...MOCK_BUNDLE.downloads[0]!,
          url: `https://proxy.fastdevelopers.in/api/proxy-download?url=${encodedSignedInner}&name=Movie&quality=480p`,
        },
      ],
    };

    const getDetailsSpy = vi
      .fn()
      .mockResolvedValue({ ...MOCK_DETAILS, provider: "jsmoviebox" });
    const getMediaBundleSpy = vi
      .fn()
      .mockResolvedValue({ ...jsBundle, fallbackUsed: false });

    vi.spyOn(serviceMod, "getMovieProviderService").mockReturnValue({
      getDetails: getDetailsSpy,
      getMediaBundle: getMediaBundleSpy,
    } as unknown as serviceMod.MovieProviderService);

    vi.spyOn(authMod, "isCurrentRequestAdmin").mockResolvedValueOnce(false);
    const guestRes = await POST(
      new NextRequest("http://localhost:3000/api/downloads/prepare", {
        method: "POST",
        body: JSON.stringify({
          provider: "moviebox",
          subjectId: "5390197429792821032",
          detailPath: "titanic-m7a9yt0abq6",
          quality: 480,
        }),
      })
    );

    expect(guestRes.status).toBe(200);
    expect(getDetailsSpy).toHaveBeenCalledWith("5390197429792821032", "jsmoviebox");
    expect(getMediaBundleSpy).toHaveBeenCalledWith({
      subjectId: "5390197429792821032",
      detailPath: "titanic-m7a9yt0abq6",
      season: 0,
      episode: 0,
      preferredProvider: "jsmoviebox",
      allowFallback: false,
    });
    const guestBody = await guestRes.json();
    expect(guestBody.authorized).toBe(true);
    expect(guestBody.provider).toBeUndefined();
    expect(guestBody.fallbackUsed).toBeUndefined();
    expect(guestBody.endpointLabel).toBeUndefined();
    expect(guestBody.deliveryUrl).toContain("proxy.fastdevelopers.in");
    expect(guestBody.deliveryUrl).toContain(`url=${encodedSignedInner}`);
    expect(guestBody.deliveryUrl).toContain("name=Titanic_1997_480p");

    vi.spyOn(authMod, "isCurrentRequestAdmin").mockResolvedValueOnce(true);
    const adminRes = await POST(
      new NextRequest("http://localhost:3000/api/downloads/prepare", {
        method: "POST",
        body: JSON.stringify({
          subjectId: "5390197429792821032",
          detailPath: "titanic-m7a9yt0abq6",
          quality: 480,
        }),
      })
    );
    const adminBody = await adminRes.json();
    expect(adminBody.provider).toBe("jsmoviebox");
    expect(adminBody.endpointLabel).toBe(
      "https://proxy.fastdevelopers.in/api/proxy-download"
    );
  });
});
