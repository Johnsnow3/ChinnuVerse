import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "../subtitles/vtt/route";

describe("GET /api/subtitles/vtt", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects non-allowlisted URLs with HTTP 403", async () => {
    const res = await GET(
      new NextRequest(
        "http://localhost:3000/api/subtitles/vtt?url=https%3A%2F%2Fevil.example.com%2Fsub.srt"
      )
    );
    expect(res.status).toBe(403);
  });

  it("falls back server-side to allowlisted nested CDN URL when outer proxy returns 502 and converts SRT to VTT", async () => {
    const srtSample =
      "\uFEFF1\r\n00:00:01,000 --> 00:00:04,500\r\nHello ChinnuVerse\r\n";

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("Bad Gateway", { status: 502 }))
      .mockResolvedValueOnce(new Response(srtSample, { status: 200 }));

    const wrappedUrl =
      "https://proxy.fastdevelopers.in/api/proxy-download?url=" +
      encodeURIComponent("https://cacdn.hakunaymatata.com/msubt/en.srt");

    const res = await GET(
      new NextRequest(
        `http://localhost:3000/api/subtitles/vtt?url=${encodeURIComponent(wrappedUrl)}&offsetMs=0`
      )
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/vtt");
    const body = await res.text();
    expect(body).toContain("WEBVTT");
    expect(body).toContain("Hello ChinnuVerse");
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(String(fetchSpy.mock.calls[1]?.[0])).toBe(
      "https://cacdn.hakunaymatata.com/msubt/en.srt"
    );
  });
});
