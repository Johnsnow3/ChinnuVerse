import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as serviceMod from "@/lib/providers/service";
import { GET } from "../media/resolve/route";

describe("GET /api/media/resolve", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects missing required subjectId or detailPath with HTTP 400", async () => {
    const res = await GET(
      new NextRequest("http://localhost:3000/api/media/resolve?subjectId=123")
    );
    expect(res.status).toBe(400);
  });

  it("resolves streams strictly via active Primary provider without secondary fallback even if a stale provider query is passed", async () => {
    const getMediaBundleSpy = vi.fn().mockResolvedValue({
      provider: "jsmoviebox",
      fallbackUsed: false,
      subjectId: "123",
      detailPath: "titanic-123",
      season: 0,
      episode: 0,
      hasResource: true,
      limited: false,
      streams: [
        {
          id: "360",
          label: "360p",
          quality: 360,
          format: "MP4",
          codec: "h264",
          url: "https://proxy.fastdevelopers.in/api/proxy?url=360",
          isAvailable: true,
        },
      ],
      downloads: [],
      captions: [],
    });

    vi.spyOn(serviceMod, "getMovieProviderService").mockReturnValue({
      getMediaBundle: getMediaBundleSpy,
    } as unknown as serviceMod.MovieProviderService);

    const res = await GET(
      new NextRequest(
        "http://localhost:3000/api/media/resolve?provider=moviebox&subjectId=123&detailPath=titanic-123"
      )
    );
    expect(res.status).toBe(200);
    expect(getMediaBundleSpy).toHaveBeenCalledWith({
      subjectId: "123",
      detailPath: "titanic-123",
      season: 0,
      episode: 0,
      allowFallback: false,
    });
  });
});
