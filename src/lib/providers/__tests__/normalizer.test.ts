import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  normalizeHomepage,
  normalizeMediaBundle,
  normalizeSearchResults,
  normalizeTitleDetails,
  parseAvailableEpisodes,
} from "../normalizer";
import {
  upstreamHomepageSchema,
  upstreamItemDetailsSchema,
  upstreamMediaSchema,
  upstreamSearchSchema,
} from "../schemas";

function readFixture(name: string): unknown {
  const full = path.join(process.cwd(), "fixtures", "api", name);
  return JSON.parse(fs.readFileSync(full, "utf8"));
}

describe("M3 provider payload normalization on sanitized M0 fixtures", () => {
  it("normalizes primary homepage fixture and filters Adult sections/items", () => {
    const parsed = upstreamHomepageSchema.parse(readFixture("primary-homepage.json"));
    const normalized = normalizeHomepage("moviebox", parsed, true);

    expect(normalized.provider).toBe("moviebox");
    expect(normalized.heroBanners.length).toBeGreaterThan(0);
    expect(normalized.sections.length).toBeGreaterThan(0);
    expect(normalized.platforms).toContain("Netflix");

    for (const section of normalized.sections) {
      for (const item of section.items) {
        expect(item.genres.map((g) => g.toLowerCase())).not.toContain("adult");
      }
    }
  });

  it("normalizes movie search and detail fixtures accurately", () => {
    const searchRaw = upstreamSearchSchema.parse(
      readFixture("primary-search-movies.json")
    );
    const searchNorm = normalizeSearchResults(
      "moviebox",
      "Inception",
      1,
      3,
      searchRaw
    );
    expect(searchNorm.items[0]?.title).toBe("Inception");
    expect(searchNorm.items[0]?.mediaType).toBe("movie");
    expect(searchNorm.items[0]?.durationSeconds).toBe(8880);
    expect(searchNorm.items[0]?.rating).toBe(8.8);

    const movieDetailsRaw = upstreamItemDetailsSchema.parse(
      readFixture("primary-item-details-movie.json")
    );
    const details = normalizeTitleDetails("moviebox", movieDetailsRaw);
    expect(details.title).toBe("Titanic");
    expect(details.mediaType).toBe("movie");
    expect(details.seasons).toEqual([]);
    expect(details.cast.length).toBeGreaterThan(0);
    expect(details.trailerUrl).toContain("macdn.aoneroom.com");
  });

  it("normalizes series seasons and honors sparse allEp episode lists", () => {
    expect(parseAvailableEpisodes(7, "1,2,4,5,6,7")).toEqual([1, 2, 4, 5, 6, 7]);
    expect(parseAvailableEpisodes(4, "")).toEqual([1, 2, 3, 4]);

    const seriesRaw = upstreamItemDetailsSchema.parse(
      readFixture("primary-item-details-series.json")
    );
    const series = normalizeTitleDetails("moviebox", seriesRaw);
    expect(series.title).toBe("Breaking Bad");
    expect(series.mediaType).toBe("series");
    expect(series.seasons.length).toBe(5);
    expect(series.seasons[0]?.seasonNumber).toBe(1);
    expect(series.seasons[0]?.availableEpisodes).toEqual([1, 2, 4, 5, 6, 7]);
  });

  it("separates playable streams from vipLocked downloads cleanly on Titanic fixture", () => {
    const mediaRaw = upstreamMediaSchema.parse(
      readFixture("primary-media-movie.json")
    );
    const bundle = normalizeMediaBundle(
      "moviebox",
      {
        subjectId: "5390197429792821032",
        detailPath: "titanic-m7a9yt0abq6",
        season: 0,
        episode: 0,
      },
      mediaRaw
    );

    expect(bundle.hasResource).toBe(true);
    // 360p (from downloads.streamUrl), 480p, 720p, 1080p (from streams[])
    expect(bundle.streams.map((s) => s.label)).toEqual([
      "360p",
      "480p",
      "720p",
      "1080p",
    ]);
    // 1080p download is vipLocked:true with empty URL, so excluded from downloads
    expect(bundle.downloads.map((d) => d.label)).toEqual(["360p", "480p", "720p"]);
    expect(bundle.captions.length).toBe(14);
    expect(bundle.captions[0]?.url).toContain("proxy.cinemind.name.ng");
  });

  it("handles missing episode S1E3 fixture as empty non-playable resource", () => {
    const emptyRaw = upstreamMediaSchema.parse(
      readFixture("primary-media-series-s1e3-empty.json")
    );
    const bundle = normalizeMediaBundle(
      "moviebox",
      {
        subjectId: "6207982430134357800",
        detailPath: "breaking-bad-ej6Bp0MCAo7",
        season: 1,
        episode: 3,
      },
      emptyRaw
    );
    expect(bundle.hasResource).toBe(false);
    expect(bundle.streams).toEqual([]);
    expect(bundle.downloads).toEqual([]);
  });
});
