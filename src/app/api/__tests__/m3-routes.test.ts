import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { GET as getSearch } from "../catalog/search/route";
import { GET as getSuggestions } from "../catalog/suggestions/route";
import { GET as getSubtitlesVtt } from "../subtitles/vtt/route";

describe("M3 catalog and subtitle API routes", () => {
  it("validates required query parameters on search and suggestions", async () => {
    const badSearch = await getSearch(
      new NextRequest("http://localhost:3000/api/catalog/search")
    );
    expect(badSearch.status).toBe(400);

    const badSuggestions = await getSuggestions(
      new NextRequest("http://localhost:3000/api/catalog/suggestions?q=")
    );
    expect(badSuggestions.status).toBe(400);
  });

  it("enforces SSRF allowlist on /api/subtitles/vtt", async () => {
    const ssrfAttempt = await getSubtitlesVtt(
      new NextRequest(
        "http://localhost:3000/api/subtitles/vtt?url=" +
          encodeURIComponent("https://169.254.169.254/latest/meta-data")
      )
    );
    expect(ssrfAttempt.status).toBe(403);

    const arbitraryDomain = await getSubtitlesVtt(
      new NextRequest(
        "http://localhost:3000/api/subtitles/vtt?url=" +
          encodeURIComponent("https://example.com/sub.srt")
      )
    );
    expect(arbitraryDomain.status).toBe(403);
  });
});
